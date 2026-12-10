import type { FastifyBaseLogger } from "fastify";
import { prisma } from "../lib/prisma.ts";

// Vencimiento de alertas (estado `vencida`, Tabla 4.3 del documento técnico).
//
// Una alerta ABIERTA vence cuando su grupo lleva 30 minutos sin un aviso nuevo.
// El grupo es el mismo que se atiende (routes/sensors.ts, atención): sensor y
// severidad. Mientras el sensor siga disparando la misma severidad, el grupo
// sigue vivo aunque sus primeras filas sean viejas: es una situación que
// continúa, no una que se olvidó.
//
// Solo `abierta`. Una `escalada` espera al servicio receptor y no caduca sola;
// las demás ya están cerradas.

/** Minutos sin aviso nuevo para que un grupo abierto venza. */
export const MINUTOS_VENCIMIENTO = 30;

/** Cada cuánto se revisa. Un minuto de desfase sobre treinta no cambia nada. */
const REVISION_MS = 60_000;

/**
 * Marca como vencidas las alertas abiertas de los grupos sin avisos recientes.
 * Devuelve cuántas cambió. Es idempotente: varias réplicas pueden correrla a la
 * vez sin pisarse.
 */
export async function vencerAlertas(): Promise<number> {
  // La tabla derivada `vivos` se materializa antes del UPDATE: MariaDB no deja
  // que una subconsulta lea la misma tabla que se está actualizando.
  return prisma.$executeRaw`
    UPDATE alerta a
    JOIN lectura l ON l.lectura_id = a.lectura_id
    LEFT JOIN (
      SELECT DISTINCT l2.sensor_id, a2.severidad
      FROM alerta a2
      JOIN lectura l2 ON l2.lectura_id = a2.lectura_id
      WHERE a2.fecha_hora >= NOW() - INTERVAL ${MINUTOS_VENCIMIENTO} MINUTE
    ) vivos ON vivos.sensor_id = l.sensor_id AND vivos.severidad = a.severidad
    SET a.estado = 'vencida'
    WHERE a.estado = 'abierta'
      AND vivos.sensor_id IS NULL
  `;
}

/** Arranca la revisión periódica. Un fallo se registra y se reintenta al minuto. */
export function startVencimientoAlertas(logger: FastifyBaseLogger): void {
  const revisar = async () => {
    try {
      const vencidas = await vencerAlertas();
      if (vencidas > 0) logger.info({ vencidas }, "alertas: grupos sin avisos marcados como vencidos");
    } catch (err: unknown) {
      logger.error({ err }, "alertas: fallo al marcar vencidas");
    }
  };
  void revisar();
  setInterval(() => void revisar(), REVISION_MS).unref();
}
