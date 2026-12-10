// Espejo de SensorReading en backend/src/types.ts. `variable` no es una unión
// cerrada en el backend (sensor.variable_medida es VARCHAR), así que aquí es string.
export type SensorReading = {
  id: string
  device: string
  variable: string
  unit: string
  value: number
  at: string
}

export type ReadingsFilter = {
  device?: string
  variable?: string
  limit?: number
}

// Espejo de SensorAlert en backend/src/types.ts. Severidad y estado son los valores
// crudos del ENUM de `alerta`; la interfaz solo los traduce para mostrarlos.
export const alertSeverities = ['baja', 'media', 'alta', 'critica'] as const
export type AlertSeverity = (typeof alertSeverities)[number]

export const alertStatuses = [
  'abierta',
  'reconocida',
  'resuelta',
  // Salen de atender la alerta (backend/src/services/atencionAlerta.ts).
  'escalada',
  'descartada',
  'vencida',
] as const
export type AlertStatus = (typeof alertStatuses)[number]

/**
 * Estados en los que la alerta ya no pide atención. Una descartada (falsa
 * alarma o artefacto) o vencida no puede seguir marcando al paciente como
 * grave. Es la misma lista que excluye el servidor al contar alertas activas.
 */
const closedStatuses: ReadonlySet<AlertStatus> = new Set(['resuelta', 'descartada', 'vencida'])

export function isActiveAlert(status: AlertStatus): boolean {
  return !closedStatuses.has(status)
}

export type SensorAlert = {
  id: string
  readingId: string
  device: string
  variable: string
  unit: string
  value: number
  type: string
  severity: AlertSeverity
  message: string | null
  status: AlertStatus
  at: string
  resolvedAt: string | null
}

export type AlertsFilter = ReadingsFilter & {
  severity?: AlertSeverity
  status?: AlertStatus
}
