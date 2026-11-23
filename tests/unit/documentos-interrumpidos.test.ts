import { describe, expect, it } from 'vitest'
import { isInterrupted, STALE_PROCESSING_MS } from '@/features/documentos/interrupted'

describe('isInterrupted', () => {
  const now = Date.parse('2026-11-23T15:00:00Z')
  it('solo aplica a documentos en procesando', () => {
    expect(isInterrupted('pendiente', null, now)).toBe(false)
    expect(isInterrupted('listo', '2026-11-23T10:00:00Z', now)).toBe(false)
  })
  it('procesando desde hace más de 3 min (o sin hora de inicio) está interrumpido', () => {
    expect(STALE_PROCESSING_MS).toBe(180_000)
    expect(isInterrupted('procesando', '2026-11-23T14:56:59Z', now)).toBe(true)
    expect(isInterrupted('procesando', '2026-11-23T14:58:00Z', now)).toBe(false)
    expect(isInterrupted('procesando', null, now)).toBe(true)
  })
})
