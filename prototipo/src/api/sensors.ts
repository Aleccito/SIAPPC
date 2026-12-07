// Copia de frontend/src/modules/sensors/api/sensorsApi.ts (mismas funciones, parámetros y tipos; solo cambian las rutas de importación).
import { request } from './http'
import type { AlertsFilter, ReadingsFilter, SensorAlert, SensorReading } from './types/sensors'

function baseParams(filters: ReadingsFilter): URLSearchParams {
  const params = new URLSearchParams()
  if (filters.device) params.set('device', filters.device)
  if (filters.variable) params.set('variable', filters.variable)
  if (filters.limit) params.set('limit', String(filters.limit))
  return params
}

export async function listReadings(filters: ReadingsFilter = {}): Promise<SensorReading[]> {
  const query = baseParams(filters).toString()
  return request<SensorReading[]>(`/sensors/readings${query ? `?${query}` : ''}`)
}

export async function listAlerts(filters: AlertsFilter = {}): Promise<SensorAlert[]> {
  const params = baseParams(filters)
  if (filters.severity) params.set('severity', filters.severity)
  if (filters.status) params.set('status', filters.status)

  const query = params.toString()
  return request<SensorAlert[]>(`/sensors/alerts${query ? `?${query}` : ''}`)
}

/** Clasificaciones de la pantalla de atención, con el valor que espera el servidor. */
export type ClasificacionAtencion = 'verdadera' | 'falsa_alarma' | 'artefacto' | 'escalada'

export type AtencionAlerta = {
  id: string
  alertId: string
  estadoAnterior: string
  estado: string
  avisos: number
  at: string
}

/** Registra la atención de una alerta y de su grupo (DEF-I-04): estado, atención y bitácora. */
export async function atenderAlerta(
  alertId: string,
  datos: { clasificacion: ClasificacionAtencion; accion: string; notas?: string },
): Promise<AtencionAlerta> {
  return request<AtencionAlerta>(`/sensors/alerts/${encodeURIComponent(alertId)}/atencion`, {
    method: 'POST',
    body: JSON.stringify(datos),
  })
}
