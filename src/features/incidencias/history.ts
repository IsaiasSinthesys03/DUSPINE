// Texto del historial de una incidencia (docs/modulos/M8_INCIDENCIAS.md §4.3). Función pura.
import { getLabelForStatus } from '@/lib/enum-labels'

export type HistoryEvent = {
  eventType: string
  fromValue: unknown
  toValue: unknown
  note: string | null
  actor: string
}

const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: 2 })
const fmtMoney = (v: unknown) => (v === null || v === undefined ? '—' : money.format(Number(v)))

export function describeEvent(e: HistoryEvent, nameOf: (id: string) => string): string {
  switch (e.eventType) {
    case 'creada':
      return `${e.actor} registró la incidencia`
    case 'estado':
      return `${e.actor} cambió el estado de ${getLabelForStatus(String(e.fromValue))} a ${getLabelForStatus(String(e.toValue))}${
        e.note ? `. Motivo: ${e.note}` : ''
      }`
    case 'asignada':
      return e.toValue ? `${e.actor} asignó a ${nameOf(String(e.toValue))}` : `${e.actor} quitó la asignación`
    case 'costo': {
      const from = (e.fromValue ?? {}) as { estimado?: unknown; real?: unknown }
      const to = (e.toValue ?? {}) as { estimado?: unknown; real?: unknown }
      const parts: string[] = []
      if (Number(from.estimado) !== Number(to.estimado)) parts.push(`estimado ${fmtMoney(from.estimado)} → ${fmtMoney(to.estimado)}`)
      if ((from.real ?? null) !== (to.real ?? null) && Number(from.real) !== Number(to.real)) {
        parts.push(`real ${fmtMoney(from.real)} → ${fmtMoney(to.real)}`)
      }
      return `${e.actor} cambió los costos${parts.length ? `: ${parts.join('; ')}` : ''}`
    }
    case 'editada':
      return `${e.actor} editó la incidencia`
    case 'foto': {
      const tipo = (e.toValue as { tipo?: string } | null)?.tipo
      return `${e.actor} agregó una foto ${tipo === 'solucion' ? 'de la solución' : 'del problema'}`
    }
    case 'comentario':
      return `${e.actor} comentó`
    default:
      return `${e.actor}: ${e.eventType}`
  }
}
