// Asistente clínico con LLM local (Docker Model Runner vía LangChain).
//
// Apoyo a la decisión, NO decide: devuelve sugerencias que el médico valida.
// Nada de lo que responde se guarda en el expediente; si el médico lo adopta,
// lo escribe él en una nota SOAP firmada.
//
// El modelo corre en el mismo servidor (Ollama): los datos del paciente no
// salen del hospital.
//
// Cada pregunta recibe un prompt base corto más la instrucción de SU tipo
// (dato, gravedad, fármaco, turno…; services/aiTemas.ts, mensajesDe) con su
// propio tope de largo. Con un solo prompt grande, un modelo de 4B ponía la plantilla de
// análisis completo en todo (prototipo/REVISION-IA-RESPUESTAS.md).

import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { StringOutputParser } from "@langchain/core/output_parsers";
import { prisma } from "../lib/prisma.ts";
import { badRequest, notFound, parseOr400 } from "../lib/http.ts";
import { DISCLAIMER, llmNoDisponible, modelo, patientContext, prioridad, riesgoCalculado } from "../lib/clinicalAi.ts";
import { generarAnalisisIA, leerAnalisisIA } from "../services/aiAuto.ts";
import { MENSAJE_FUERA_DE_TEMA, PARAMETROS, detectarTemas, detectarTipo, esFueraDeTema, tiposMencionados, mensajesDe, temasDelTipo, type Tema, type TipoPregunta } from "../services/aiTemas.ts";
import { estadoPaciente, haceTexto } from "../services/aiParse.ts";
import { detectarDatosFijos, lineasDatosFijos, type DatoFijo } from "../services/aiDatosFijos.ts";
import { anonimizarTodo } from "../services/aiPrivacidad.ts";
import { env } from "../env.ts";
import { recordAudit } from "../lib/audit.ts";

// Bitácora de cada consulta a la IA: quién, sobre qué paciente, de qué tipo,
// cuánto tardó y si falló. Va a `auditoria` (entidad "consulta_ia") para verla
// en la pantalla de Bitácora con sus filtros. Nunca guarda la pregunta ni la
// respuesta: pueden traer datos clínicos o nombres.
type ResultadoIA = "ok" | "error" | "cancelada";
async function bitacoraIA(
  req: { user: { sub: string | number }; log: { error: (o: object, m: string) => void } },
  e: { patientId: number; tipo: string; resultado: ResultadoIA; inicio: number; error?: string },
): Promise<void> {
  const partes = [`tipo=${e.tipo}`, `resultado=${e.resultado}`, `duracion=${Date.now() - e.inicio}ms`];
  if (e.error) partes.push(`error=${e.error}`);
  try {
    await recordAudit(prisma, {
      actorId: req.user.sub, entidad: "consulta_ia", registroId: e.patientId, accion: "INSERT", observacion: partes.join(", "),
    });
  } catch (err: unknown) {
    // Una consulta no cambia datos: si la bitácora falla no se le quita la respuesta al médico, pero queda en el log.
    req.log.error({ reason: err instanceof Error ? err.message : "desconocido" }, "bitacora consulta_ia: no se pudo registrar");
  }
}

const motivo = (err: unknown) => (err instanceof Error ? `${err.name}: ${err.message.slice(0, 200)}` : "desconocido");

const salidaTexto = new StringOutputParser();

/** El modelo con el tope y la temperatura del tipo, ya con salida en texto. */
const cadena = (tipo: TipoPregunta) => modelo(PARAMETROS[tipo]).pipe(salidaTexto);

// Toda consulta va sobre un paciente: sin él la IA no tiene datos reales y
// respondería en el aire.
const bodySchema = z.object({
  patientId: z.coerce.number({ message: "Selecciona un paciente" }).int().positive(),
  symptoms: z.string().trim().max(5_000).optional(),
  question: z.string().trim().max(5_000).optional(),
}).refine((v) => v.symptoms || v.question, {
  message: "Escribe la consulta",
});

function marco(evento: string, datos: unknown): string {
  return `event: ${evento}\ndata: ${JSON.stringify(datos)}\n\n`;
}

/**
 * Quién es el paciente, quién lo atiende y dónde está. Solo para la consulta
 * del médico: el análisis automático no lo necesita para proponer hipótesis.
 */
async function datosAdministrativos(patientId: number, hospitalId: number, temas: Set<Tema>) {
  const p = await prisma.paciente.findFirst({
    where: { paciente_id: patientId, hospital_id: hospitalId },
    select: {
      nombre: true,
      estado: true,
      fecha_nacimiento: true,
      sexo: true,
      tipo_sangre: true,
      medicos: {
        where: { activo: true },
        orderBy: { fecha_asignacion: "desc" },
        select: { motivo: true, usuario: { select: { nombre: true, rol: { select: { nombre: true, etiqueta: true } } } } },
      },
      ingresos: {
        where: { estado: "activo" },
        orderBy: { fecha_ingreso: "desc" },
        take: 1,
        select: { fecha_ingreso: true, cama: { select: { codigo: true, unidad: { select: { nombre: true } } } } },
      },
    },
  });
  if (!p) throw notFound("Paciente no encontrado");

  // En `medico_paciente` también hay enfermería: no cuenta como médico a cargo.
  // Al modelo solo le llega cuántos hay y su rol, nunca el nombre: los nombres
  // los muestra el backend (services/aiDatosFijos.ts).
  const listar = (filas: typeof p.medicos) =>
    filas.map(({ usuario }) => usuario.rol.etiqueta).join(", ");
  const medicos = listar(p.medicos.filter((m) => m.usuario.rol.nombre === "medico"));
  const otros = listar(p.medicos.filter((m) => m.usuario.rol.nombre !== "medico"));
  const ingreso = p.ingresos[0];
  const texto = [
    `Estado del paciente: ${estadoPaciente(p.estado)}`,
    ...(temas.has("equipo") ? [
      `Médico a cargo: ${medicos ? "tiene médico asignado" : "este paciente todavía no tiene un médico asignado"}`,
      `Otro personal a cargo: ${otros || "todavía no hay nadie más asignado"}`,
    ] : []),
    ...(temas.has("ubicacion") ? [
      `Cama: ${ingreso?.cama ? `${ingreso.cama.codigo} (${ingreso.cama.unidad.nombre})` : "todavía no tiene una cama asignada"}`,
      `Ingreso activo: ${ingreso ? `desde ${haceTexto(ingreso.fecha_ingreso)}` : "no tiene un ingreso activo"}`,
    ] : []),
  ].join("\n");
  const ficha = {
    nombre: p.nombre,
    nacimiento: p.fecha_nacimiento,
    sexo: p.sexo,
    tipoSangre: p.tipo_sangre,
    medicos: p.medicos.filter((m) => m.usuario.rol.nombre === "medico").map((m) => m.usuario.nombre),
    cama: ingreso?.cama ? `${ingreso.cama.codigo} (${ingreso.cama.unidad.nombre})` : null,
  };
  // Nombres que no deben llegar al modelo aunque estén escritos en la pregunta.
  const personas = p.medicos.map((m) => m.usuario.nombre);
  return { nombre: p.nombre, personas, texto, ficha };
}

const NOMBRE_DATO: Record<DatoFijo, string> = {
  nombre: "el nombre",
  edad: "la edad",
  sexo: "el sexo",
  sangre: "el tipo de sangre",
  medico: "el médico a cargo",
  cama: "la cama",
};

/** Valida el cuerpo y arma el tipo, el contexto y los mensajes. Lanza 400/404 antes de tocar el LLM. */
async function prepararConsulta(body: unknown, hospitalId: number) {
  const input = parseOr400(bodySchema, body);
  // Nombre, edad, sexo, sangre, médico y cama los escribe el backend con el
  // valor de la base (services/aiDatosFijos.ts). Si la pregunta solo pedía eso,
  // el modelo no se consulta.
  const fijos = detectarDatosFijos(input.question ?? "");
  // Una pregunta que no es del paciente no llega al modelo: ocuparía el único
  // hilo del LLM y su respuesta saldría con el aviso de sugerencia clínica.
  // Las que piden un dato de la ficha (nombre, edad, cama…) sí son del paciente.
  if (fijos.datos.length === 0 && esFueraDeTema(input.question ?? "", Boolean(input.symptoms))) {
    throw badRequest(MENSAJE_FUERA_DE_TEMA);
  }
  const soloFicha = fijos.datos.length > 0 && fijos.resto === "" && !input.symptoms;
  const tipo = detectarTipo(input.question ?? input.symptoms ?? "", Boolean(input.symptoms));
  // Las secciones que la pregunta nombra, más las que su tipo necesita.
  const temas = detectarTemas(input.question ?? "");
  for (const tema of temasDelTipo(tipo)) temas.add(tema);
  // Lo que la pregunta nombra además de lo que pide también entra al contexto.
  // Una pregunta de "dato" no: leer un valor no necesita el resto del expediente.
  for (const otro of tipo === "dato" ? [] : tiposMencionados(input.question ?? "")) {
    for (const tema of temasDelTipo(otro)) temas.add(tema);
  }
  const [clinico, admin] = await Promise.all([
    patientContext(input.patientId, hospitalId, temas),
    datosAdministrativos(input.patientId, hospitalId, temas),
  ]);
  const context = `${admin.texto}\n${clinico}`;
  const consulta = [
    input.symptoms && `Síntomas/hallazgos: ${input.symptoms}`,
    input.question,
  ].filter(Boolean).join("\n");
  // Lo ya respondido no se le pide al modelo: sin esta línea lo repetía o, peor,
  // contestaba solo eso y se saltaba lo demás.
  const yaRespondido = fijos.datos.length
    ? `\n(El sistema ya respondió ${fijos.datos.map((d) => NOMBRE_DATO[d]).join(", ")}: no lo repitas y responde solo lo demás.)`
    : "";
  // Sin nombre: "[paciente]" si el médico lo escribió en la pregunta.
  const question = anonimizarTodo(`Sobre el paciente: ${consulta}${yaRespondido}`, [admin.nombre], admin.personas);
  // Gravedad y pronóstico: el riesgo lo escribe el backend con los puntajes reales y el modelo solo agrega lo que más
  // pesa (prototipo/REVISION-DETALLES.md, A5). Sale primero, así el médico lo lee en el acto.
  const riesgo = !soloFicha && (tipo === "gravedad" || tipo === "pronostico")
    ? `${(await riesgoCalculado(input.patientId, hospitalId, tipo === "pronostico")).join("\n")}\n`
    : "";
  const ficha = fijos.datos.length ? `${lineasDatosFijos(fijos.datos, admin.ficha).join("\n")}\n\n` : "";
  return { input, tipo, soloFicha, encabezado: ficha + riesgo, mensajes: mensajesDe(tipo, context, question) };
}

export default async function aiRoutes(app: FastifyInstance) {
  // Sin esto `req.user` queda vacío y requirePermission revienta con un 500.
  app.addHook("preHandler", app.authenticate);

  // Permiso propio del asistente: en el seed, médico y administrador. Es
  // aparte de `notas_soap` para no tener que darle al admin escritura de notas
  // (podría firmar contenido clínico) solo para que consulte a la IA.
  const medico = [app.requirePermission("asistente_ia", "ver")];

  app.post(
    "/ai/assist",
    { preHandler: medico, config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (req) => {
      const inicio = Date.now();
      const { input, tipo, soloFicha, encabezado, mensajes } = await prepararConsulta(req.body, req.hospitalId);
      if (soloFicha) {
        req.log.info({ userId: req.user.sub, patientId: input.patientId, tipo: "ficha" }, "ai_assist");
        await bitacoraIA(req, { patientId: input.patientId, tipo: "ficha", resultado: "ok", inicio });
        return { model: env.llm.model, tipo: "dato", answer: encabezado.trimEnd(), disclaimer: DISCLAIMER };
      }

      let answer: string;
      // La consulta del médico va primero: el análisis automático espera o se corta.
      const terminar = prioridad.empieza();
      try {
        answer = encabezado + (await cadena(tipo).invoke(mensajes));
      } catch (err: unknown) {
        // Sin contenido clínico en el log: solo el tipo de error.
        req.log.error({ reason: err instanceof Error ? err.name : "desconocido" }, "ai_assist: LLM no disponible");
        await bitacoraIA(req, { patientId: input.patientId, tipo, resultado: "error", inicio, error: motivo(err) });
        throw llmNoDisponible();
      } finally {
        terminar();
      }

      req.log.info({ userId: req.user.sub, patientId: input.patientId, tipo }, "ai_assist");
      await bitacoraIA(req, { patientId: input.patientId, tipo, resultado: "ok", inicio });

      return {
        model: env.llm.model,
        tipo,
        answer,
        disclaimer: DISCLAIMER,
      };
    },
  );

  // Misma consulta que POST /ai/assist, pero la respuesta llega por SSE a
  // medida que el modelo la genera: en CPU tarda más de un minuto y así el
  // médico empieza a leer en segundos. Es POST (lleva cuerpo), así que el
  // navegador lo lee con fetch y no con EventSource.
  //
  // Marcos:
  //   event: inicio  data: {model, tipo, disclaimer}
  //   event: trozo   data: {text}            (n veces)
  //   event: fin     data: {}
  //   event: error   data: {error}           (en lugar de `fin`)
  // Los errores de validación, permiso y paciente inexistente salen ANTES de
  // abrir el flujo, como JSON normal con su código HTTP.
  app.post(
    "/ai/assist/stream",
    { preHandler: medico, config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const inicio = Date.now();
      const { input, tipo, soloFicha, encabezado, mensajes } = await prepararConsulta(req.body, req.hospitalId);

      // Si el médico cierra la pestaña se corta también la generación: el LLM
      // es de un solo hilo y no debe seguir ocupado para nadie.
      const control = new AbortController();
      reply.raw.on("close", () => control.abort());

      reply.raw.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        // Sin esto nginx guarda los trozos y el médico no ve nada hasta el final.
        "X-Accel-Buffering": "no",
      });
      reply.raw.write(marco("inicio", { model: env.llm.model, tipo, disclaimer: DISCLAIMER }));
      if (encabezado) reply.raw.write(marco("trozo", { text: encabezado }));
      if (soloFicha) {
        reply.raw.write(marco("fin", {}));
        reply.raw.end();
        req.log.info({ userId: req.user.sub, patientId: input.patientId, tipo: "ficha" }, "ai_assist_stream");
        await bitacoraIA(req, { patientId: input.patientId, tipo: "ficha", resultado: "ok", inicio });
        return reply;
      }

      const terminar = prioridad.empieza();
      try {
        const flujo = await cadena(tipo).stream(mensajes, { signal: control.signal });
        for await (const text of flujo) {
          if (text) reply.raw.write(marco("trozo", { text }));
        }
        reply.raw.write(marco("fin", {}));
        req.log.info({ userId: req.user.sub, patientId: input.patientId, tipo }, "ai_assist_stream");
        await bitacoraIA(req, { patientId: input.patientId, tipo, resultado: "ok", inicio });
      } catch (err: unknown) {
        if (control.signal.aborted) {
          // El médico detuvo la respuesta o cerró la pestaña.
          await bitacoraIA(req, { patientId: input.patientId, tipo, resultado: "cancelada", inicio });
        } else {
          req.log.error({ reason: err instanceof Error ? err.name : "desconocido" }, "ai_assist_stream: LLM no disponible");
          reply.raw.write(marco("error", { error: llmNoDisponible().message }));
          await bitacoraIA(req, { patientId: input.patientId, tipo, resultado: "error", inicio, error: motivo(err) });
        }
      } finally {
        terminar();
        reply.raw.end();
      }
      return reply;
    },
  );

  // Último análisis automático (services/aiAuto.ts). Se consulta por paciente y
  // no en lote: el tablero solo lo pide para los pocos pacientes críticos.
  app.get("/ai/assist/:patientId", { preHandler: medico }, async (req) => {
    const { patientId } = parseOr400(z.object({ patientId: z.coerce.number().int().positive() }), req.params);
    const existe = await prisma.paciente.count({ where: { paciente_id: patientId, hospital_id: req.hospitalId } });
    if (!existe) throw notFound("Paciente no encontrado");
    return { analysis: await leerAnalisisIA(patientId), disclaimer: DISCLAIMER };
  });

  // Ideas a pedido: el médico las genera desde el expediente aunque el
  // paciente no tenga alertas. Mismo formato corto que el análisis automático.
  app.post(
    "/ai/assist/:patientId/ideas",
    { preHandler: medico, config: { rateLimit: { max: 5, timeWindow: "1 minute" } } },
    async (req) => {
      const { patientId } = parseOr400(z.object({ patientId: z.coerce.number().int().positive() }), req.params);
      const existe = await prisma.paciente.count({ where: { paciente_id: patientId, hospital_id: req.hospitalId } });
      if (!existe) throw notFound("Paciente no encontrado");
      const inicio = Date.now();
      // Lo pide el médico: tiene prioridad sobre el análisis automático.
      const terminar = prioridad.empieza();
      try {
        const analysis = await generarAnalisisIA(patientId, req.hospitalId);
        req.log.info({ userId: req.user.sub, patientId }, "ai_ideas");
        await bitacoraIA(req, { patientId, tipo: "ideas", resultado: "ok", inicio });
        return { analysis, disclaimer: DISCLAIMER };
      } catch (err: unknown) {
        // El mensaje del error (timeout, conexión, "JSON inválido") no lleva datos del paciente.
        req.log.error({ patientId, reason: motivo(err) }, "ai_ideas: falló");
        await bitacoraIA(req, { patientId, tipo: "ideas", resultado: "error", inicio, error: motivo(err) });
        throw llmNoDisponible();
      } finally {
        terminar();
      }
    },
  );
}
