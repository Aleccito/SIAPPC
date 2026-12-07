// Regla de la atención de una alerta (Ingeniería de Sistemas II, Tabla 1.3 y
// Tabla 4.3 del documento técnico). Vive aparte de la ruta para poder probarla
// sin base de datos: es lo que ejecutan los casos CP-23 a CP-36.
import { z } from "zod";
import type { AlertStatus } from "../types.ts";

export const clasificaciones = ["verdadera", "falsa_alarma", "artefacto", "escalada"] as const;
export type Clasificacion = (typeof clasificaciones)[number];

/**
 * Cuerpo de POST /sensors/alerts/:id/atencion. Los mismos límites que valida la
 * pantalla de confirmación: acción obligatoria de 10 a 500 caracteres y notas
 * opcionales de hasta 500, sin contar espacios al inicio y al final.
 */
export const atencionSchema = z.object({
  clasificacion: z.enum(clasificaciones),
  accion: z.string().trim().min(10, "Escriba al menos 10 caracteres").max(500, "Máximo 500 caracteres"),
  notas: z
    .string()
    .trim()
    .max(500, "Máximo 500 caracteres")
    .optional()
    .transform((v) => (v ? v : null)),
});
export type Atencion = z.infer<typeof atencionSchema>;

/**
 * Estado al que pasa una alerta al atenderla, o `null` si la transición no
 * existe (Tabla 4.3). Solo se atiende una alerta Abierta, o una Escalada cuando
 * el servicio receptor la toma como verdadera. Reconocida, Resuelta, Descartada
 * y Vencida no admiten atención: la ruta responde 409.
 */
export function estadoTrasAtencion(actual: AlertStatus, clasificacion: Clasificacion): AlertStatus | null {
  if (actual === "abierta") {
    if (clasificacion === "verdadera") return "reconocida";
    if (clasificacion === "escalada") return "escalada";
    return "descartada";
  }
  if (actual === "escalada" && clasificacion === "verdadera") return "reconocida";
  return null;
}
