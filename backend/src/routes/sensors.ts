import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { Prisma } from "../generated/prisma/client.ts";
import { prisma } from "../lib/prisma.ts";
import { cached, cacheKey } from "../lib/cache.ts";
import { conflict, notFound, parseOr400 } from "../lib/http.ts";
import { recordAudit } from "../lib/audit.ts";
import { atencionSchema, estadoTrasAtencion } from "../services/atencionAlerta.ts";
import { env } from "../env.ts";
import { alertSeverities, alertStatuses } from "../types.ts";
import type { AlertaRow, AlertStatus, LecturaRow, SensorAlert, SensorReading } from "../types.ts";

function toReading(row: LecturaRow): SensorReading {
  return {
    id: String(row.lectura_id),
    device: row.codigo,
    variable: row.variable_medida,
    unit: row.unidad,
    value: Number(row.valor),
    at: new Date(row.fecha_hora).toISOString(),
  };
}

function toAlert(row: AlertaRow): SensorAlert {
  return {
    id: String(row.alerta_id),
    readingId: String(row.lectura_id),
    device: row.codigo,
    variable: row.variable_medida,
    unit: row.unidad,
    value: Number(row.valor),
    type: row.tipo,
    severity: row.severidad,
    message: row.mensaje,
    status: row.estado,
    at: new Date(row.fecha_hora).toISOString(),
    resolvedAt: row.fecha_resolucion ? new Date(row.fecha_resolucion).toISOString() : null,
  };
}

const querySchema = z.object({
  device: z.string().min(1).max(50).optional(),
  variable: z.string().min(1).max(60).optional(),
  limit: z.coerce.number().int().positive().max(500).default(100),
});

const alertsQuerySchema = querySchema.extend({
  severity: z.enum(alertSeverities).optional(),
  status: z.enum(alertStatuses).optional(),
});

function whereClause(conditions: Prisma.Sql[]): Prisma.Sql {
  return conditions.length ? Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}` : Prisma.empty;
}

// Lecturas y alertas que alimentan el tablero de sensores y los reportes del
// frontend; ambas se llenan desde la ingesta MQTT (services/mqttIngest.ts).
//
// Van por consulta cruda a propósito: son tres JOIN sobre las dos tablas que
// crecen sin techo —una lectura por segundo y por sensor— y el plan que sale
// del `LIMIT` sobre `ix_lectura_sensor_fecha` es el motivo de que la pantalla
// responda. Con el constructor de consultas el SQL final queda fuera de la
// vista, y aquí lo que se está afinando es exactamente ese SQL.
//
// Las dos van además por caché en Redis (lib/cache.ts) con TTL corto, porque el
// tablero las repite en cada refresco para todos los usuarios conectados.
//
// Las dos filtran por el hospital de la sesión (`d.hospital_id`), y por eso el
// hospital ENTRA en la clave de caché: sin él, un usuario leería la respuesta
// cacheada de otro hospital.
export default async function sensorsRoutes(app: FastifyInstance) {
  app.addHook("preHandler", app.authenticate);

  app.get("/sensors/readings", { preHandler: [app.requirePermission("monitoreo", "ver")] }, async (req) => {
    const { device, variable, limit } = parseOr400(querySchema, req.query);
    const hospitalId = req.hospitalId;

    // Se construye desde los valores ya validados por zod (`limit` es número,
    // no la cadena que vino en la URL), así una query basura nunca crea clave.
    const key = cacheKey("readings", { hospitalId, device, variable, limit });

    return cached(key, env.sensorsCacheTtl, req.log, async () => {
      const conditions: Prisma.Sql[] = [Prisma.sql`d.hospital_id = ${hospitalId}`];
      if (device) conditions.push(Prisma.sql`d.codigo = ${device}`);
      if (variable) conditions.push(Prisma.sql`s.variable_medida = ${variable}`);

      const rows = await prisma.$queryRaw<LecturaRow[]>`
        SELECT l.lectura_id, l.valor, l.fecha_hora, s.variable_medida, v.unidad, d.codigo
        FROM lectura l
        JOIN sensor s ON s.sensor_id = l.sensor_id
        JOIN variable v ON v.codigo = s.variable_medida
        JOIN dispositivo d ON d.dispositivo_id = s.dispositivo_id
        ${whereClause(conditions)}
        ORDER BY l.fecha_hora DESC
        LIMIT ${limit}
      `;
      return rows.map(toReading);
    });
  });

  app.get("/sensors/alerts", { preHandler: [app.requirePermission("alertas", "ver")] }, async (req) => {
    const { device, variable, severity, status, limit } = parseOr400(alertsQuerySchema, req.query);
    const hospitalId = req.hospitalId;

    const key = cacheKey("alerts", { hospitalId, device, variable, severity, status, limit });

    return cached(key, env.sensorsCacheTtl, req.log, async () => {
      const conditions: Prisma.Sql[] = [Prisma.sql`d.hospital_id = ${hospitalId}`];
      if (device) conditions.push(Prisma.sql`d.codigo = ${device}`);
      if (variable) conditions.push(Prisma.sql`s.variable_medida = ${variable}`);
      if (severity) conditions.push(Prisma.sql`a.severidad = ${severity}`);
      if (status) conditions.push(Prisma.sql`a.estado = ${status}`);

      // alerta.fecha_hora es DATETIME (segundos), así que un lote de alertas
      // del mismo segundo empataría: alerta_id desempata por orden de
      // inserción.
      const rows = await prisma.$queryRaw<AlertaRow[]>`
        SELECT a.alerta_id, a.lectura_id, a.tipo, a.severidad, a.mensaje, a.estado,
               a.fecha_hora, a.fecha_resolucion,
               l.valor, s.variable_medida, v.unidad, d.codigo
        FROM alerta a
        JOIN lectura l ON l.lectura_id = a.lectura_id
        JOIN sensor s ON s.sensor_id = l.sensor_id
        JOIN variable v ON v.codigo = s.variable_medida
        JOIN dispositivo d ON d.dispositivo_id = s.dispositivo_id
        ${whereClause(conditions)}
        ORDER BY a.fecha_hora DESC, a.alerta_id DESC
        LIMIT ${limit}
      `;
      return rows.map(toAlert);
    });
  });
  // Atender una alerta (DEF-I-04 y DEF-I-06 del documento técnico de
  // Ingeniería de Sistemas II). Antes la atención solo quedaba en el navegador.
  //
  // Se atiende el GRUPO, no una fila: las pantallas agrupan por sensor y
  // severidad (prototipo/src/lib/alerts.ts) y el médico atiende lo que ve, que
  // es un grupo con su conteo. Si solo cambiara la fila pulsada, el resto del
  // grupo seguiría abierto y el grupo volvería a aparecer.
  //
  // Estado, atención y bitácora van en una sola transacción: si no se puede
  // dejar constancia de quién atendió, la alerta no cambia (RNF-04).
  const atencionParams = z.object({ id: z.string().regex(/^\d+$/, "Id de alerta no válido") });

  app.post("/sensors/alerts/:id/atencion", { preHandler: [app.requirePermission("alertas", "editar")] }, async (req, reply) => {
    const { id } = parseOr400(atencionParams, req.params);
    const input = parseOr400(atencionSchema, req.body);
    const hospitalId = req.hospitalId;

    const result = await prisma.$transaction(async (tx) => {
      // FOR UPDATE: dos personas que atienden la misma alerta a la vez no
      // pueden registrar las dos; la segunda ve el estado ya cambiado y recibe 409.
      const [alerta] = await tx.$queryRaw<Array<{ alerta_id: bigint; estado: AlertStatus; severidad: string; sensor_id: number }>>`
        SELECT a.alerta_id, a.estado, a.severidad, l.sensor_id
        FROM alerta a
        JOIN lectura l ON l.lectura_id = a.lectura_id
        JOIN sensor s ON s.sensor_id = l.sensor_id
        JOIN dispositivo d ON d.dispositivo_id = s.dispositivo_id
        WHERE a.alerta_id = ${BigInt(id)} AND d.hospital_id = ${hospitalId}
        FOR UPDATE
      `;
      // Una alerta de otro hospital responde igual que una que no existe.
      if (!alerta) throw notFound(`No existe la alerta ${id}`);

      const nuevo = estadoTrasAtencion(alerta.estado, input.clasificacion);
      if (!nuevo) throw conflict(`Una alerta en estado ${alerta.estado} no se puede atender`);

      const grupo = await tx.$queryRaw<Array<{ alerta_id: bigint }>>`
        SELECT a.alerta_id
        FROM alerta a
        JOIN lectura l ON l.lectura_id = a.lectura_id
        WHERE l.sensor_id = ${alerta.sensor_id}
          AND a.severidad = ${alerta.severidad}
          AND a.estado = ${alerta.estado}
        FOR UPDATE
      `;
      const ids = grupo.map((g) => g.alerta_id);

      await tx.alerta.updateMany({ where: { alerta_id: { in: ids } }, data: { estado: nuevo } });
      const atencion = await tx.alertaAtencion.create({
        data: {
          alerta_id: alerta.alerta_id,
          usuario_id: Number(req.user.sub),
          clasificacion: input.clasificacion,
          accion: input.accion,
          notas: input.notas,
        },
      });
      await recordAudit(tx, {
        actorId: req.user.sub,
        entidad: "alerta",
        registroId: String(alerta.alerta_id),
        accion: "UPDATE",
        // Sin la acción ni las notas: son texto clínico y la bitácora la lee
        // quien tenga permiso de auditoría, no necesariamente de alertas.
        observacion: `atendió la alerta como ${input.clasificacion}: ${alerta.estado} → ${nuevo} (${ids.length} avisos del grupo)`,
      });

      return {
        id: String(atencion.atencion_id),
        alertId: String(alerta.alerta_id),
        estadoAnterior: alerta.estado,
        estado: nuevo,
        avisos: ids.length,
        at: atencion.fecha_hora.toISOString(),
      };
    });

    return reply.code(201).send(result);
  });
}
