import { describe, expect, it } from 'vitest'
import { detailLevel, NUM_PREDICT } from '@/features/asistente/detail'

// Nivel de detalle de la respuesta (docs/08_PLAN_ASISTENTE_V2.md §5.2, fase 20).

describe('detailLevel', () => {
  it.each([
    'Dame semana por semana las causas del atraso de la obra B, con cifras.',
    'Explica en detalle el cambio en el estribo oriente de la obra B.',
    'Lista el monto y el plazo del contrato de cada obra.',
    'Compara con cifras el avance real y el planeado de la obra B.',
    'Sé más específico',
    'Dame más detalle',
    'ESPECÍFICAMENTE qué pasó con el concreto',
    '¿Cuáles son los pasos del plan de recuperación?',
  ])('detallado: %s', (q) => expect(detailLevel(q)).toBe('detallado'))

  it.each([
    '¿Por qué se atrasó la obra B?',
    '¿Cuánto es la penalización por atraso de la obra B?',
    '¿Qué temperatura hay en Mérida?',
    '¿Cómo va la obra C?',
    '¿El concreto está listo?',
  ])('normal: %s', (q) => expect(detailLevel(q)).toBe('normal'))

  it('más tokens para las respuestas detalladas, y más que los 220 de antes', () => {
    expect(NUM_PREDICT.normal).toBeGreaterThan(220)
    expect(NUM_PREDICT.detallado).toBeGreaterThan(NUM_PREDICT.normal)
  })
})