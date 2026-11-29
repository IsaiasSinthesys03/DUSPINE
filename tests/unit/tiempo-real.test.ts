import { afterEach, describe, expect, it, vi } from 'vitest'
import { createBatcher } from '@/lib/realtime/debounce'
import { notificationText, relativeTime, type NotificationRow } from '@/features/notificaciones/format'

afterEach(() => vi.useRealTimers())

describe('createBatcher', () => {
  it('5 eventos en 200 ms → un solo flush(5)', () => {
    vi.useFakeTimers()
    const flush = vi.fn()
    const b = createBatcher(1000, flush)
    for (let i = 0; i < 5; i++) {
      b.push()
      vi.advanceTimersByTime(40)
    }
    expect(flush).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(flush).toHaveBeenCalledTimes(1)
    expect(flush).toHaveBeenCalledWith(5)
  })
  it('cancel evita el flush y reinicia el conteo', () => {
    vi.useFakeTimers()
    const flush = vi.fn()
    const b = createBatcher(500, flush)
    b.push()
    b.cancel()
    vi.advanceTimersByTime(1000)
    expect(flush).not.toHaveBeenCalled()
    b.push()
    vi.advanceTimersByTime(500)
    expect(flush).toHaveBeenCalledWith(1)
  })
})

describe('notificationText', () => {
  const base: NotificationRow = { id: 'n', type: 'asignada', title: 'Incidencia B-15 asignada a ti', body: 'Fuga', incidentId: 'i1', projectId: 'p1', readAt: null, createdAt: '2026-11-28T10:00:00Z' }
  it.each([
    [{ ...base }, 'Incidencia B-15 asignada a ti'],
    [{ ...base, type: 'estado', title: 'Incidencia B-15: CLOSED' }, 'Incidencia B-15: Cerrada'],
    [{ ...base, type: 'estado', title: 'Incidencia C-9: IN_REVIEW' }, 'Incidencia C-9: En revisión'],
    [{ ...base, type: 'comentario', title: 'Comentario en incidencia B-15' }, 'Comentario en incidencia B-15'],
  ])('%o', (n, title) => {
    expect(notificationText(n)).toEqual({ title, body: 'Fuga', href: '/dashboard/incidencias/i1' })
  })
  it('sin incidencia va a la obra o a la lista', () => {
    expect(notificationText({ ...base, incidentId: null }).href).toBe('/dashboard/obras/p1')
    expect(notificationText({ ...base, incidentId: null, projectId: null }).href).toBe('/dashboard/notificaciones')
  })
})

describe('relativeTime', () => {
  const now = Date.parse('2026-11-28T12:00:00Z')
  it.each([
    ['2026-11-28T11:59:30Z', 'hace un momento'],
    ['2026-11-28T11:58:00Z', 'hace 2 min'],
    ['2026-11-28T11:00:00Z', 'hace 1 h'],
    ['2026-11-25T12:00:00Z', 'hace 3 d'],
  ])('%s → %s', (iso, text) => expect(relativeTime(iso, now)).toBe(text))
})
