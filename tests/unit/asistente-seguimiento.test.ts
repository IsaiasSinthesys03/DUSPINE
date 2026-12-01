import { describe, expect, it } from 'vitest'
import { formatHistory, isFollowUp, lacksTopic, MAX_HISTORY_ANSWER, parseHistory, standaloneQuery, type HistoryTurn } from '@/features/asistente/followup'

// Memoria corta y seguimiento (docs/08_PLAN_ASISTENTE_V2.md §6, fase 21).

const prevB: HistoryTurn = { question: '¿Por qué se atrasó la obra B?', answer: 'Por lluvia [1] y concreto [2].', obra: 'B' }
const prevA: HistoryTurn = { question: '¿Cuál es el monto del contrato de la obra A?', answer: '$62,400,000 [1].', obra: 'A' }

describe('isFollowUp', () => {
  it.each(['Sé más específico', 'Dame más detalle', '¿Y el de la obra C?', '¿Y cuánto cuesta la penalización?', '¿Por qué?', 'Explica eso', 'Dame cifras', 'detalla'])(
    'seguimiento con historial: %s',
    (q) => expect(isFollowUp(q, true)).toBe(true)
  )
  it.each(['¿Por qué se atrasó la obra B?', '¿Cuál es el plan de recuperación de la obra B?', '¿Pasaron las pruebas de concreto de la obra C?', '¿Qué temperatura hay en Mérida?'])(
    'pregunta nueva: %s',
    (q) => expect(isFollowUp(q, true)).toBe(false)
  )
  it('sin historial nunca es seguimiento', () => expect(isFollowUp('Sé más específico', false)).toBe(false))
})

describe('lacksTopic', () => {
  it.each(['Sé más específico', 'Dame más detalle', 'detalla', 'Explícame más', 'Dame cifras', '¿Y el de la obra C?', '¿Y la obra A?'])('sin tema propio: %s', (q) => expect(lacksTopic(q)).toBe(true))
  it.each(['¿Y cuánto cuesta la penalización?', '¿Y el avance de la obra C?'])('con tema propio: %s', (q) => expect(lacksTopic(q)).toBe(false))
})

describe('standaloneQuery', () => {
  it('"Sé más específico" busca con la pregunta anterior y hereda la obra', () => {
    expect(standaloneQuery('Sé más específico', [prevB])).toEqual({ query: '¿Por qué se atrasó la obra B? Sé más específico', modelQuestion: '¿Por qué se atrasó la obra B? (Sé más específico)', inheritedObra: 'B', mode: 'ampliar' })
  })
  it('"¿Y cuánto cuesta la penalización?" busca la pregunta propia con la obra anterior', () => {
    expect(standaloneQuery('¿Y cuánto cuesta la penalización?', [prevB])).toEqual({ query: '¿Y cuánto cuesta la penalización?', modelQuestion: '¿Y cuánto cuesta la penalización?', inheritedObra: 'B', mode: 'seguimiento' })
  })
  it('"¿Y el de la obra C?" repite la pregunta anterior (la obra mencionada gana al resolver el filtro)', () => {
    expect(standaloneQuery('¿Y el de la obra C?', [prevA])).toEqual({ query: '¿Cuál es el monto del contrato de la obra C?', modelQuestion: '¿Cuál es el monto del contrato de la obra C?', inheritedObra: 'A', mode: 'ampliar' })
    expect(standaloneQuery('¿Y la obra c?', [prevA]).query).toBe('¿Cuál es el monto del contrato de la obra C?')
  })
  it('una pregunta nueva no usa el historial', () => {
    expect(standaloneQuery('¿Pasaron las pruebas de concreto de la obra C?', [prevB])).toEqual({ query: '¿Pasaron las pruebas de concreto de la obra C?', modelQuestion: '¿Pasaron las pruebas de concreto de la obra C?', inheritedObra: null, mode: 'nueva' })
  })
  it('usa el último turno', () => {
    expect(standaloneQuery('Dame más detalle', [prevA, prevB]).query).toBe('¿Por qué se atrasó la obra B? Dame más detalle')
  })
})

describe('parseHistory', () => {
  it('conserva los últimos 3 turnos y recorta respuestas largas', () => {
    const many = Array.from({ length: 5 }, (_, i) => ({ question: `p${i}`, answer: 'x'.repeat(900), obra: null }))
    const h = parseHistory(many)
    expect(h.map((t) => t.question)).toEqual(['p2', 'p3', 'p4'])
    expect(h[0].answer).toHaveLength(MAX_HISTORY_ANSWER)
  })
  it('descarta lo que no cumple sin lanzar error', () => {
    expect(parseHistory('nada')).toEqual([])
    expect(parseHistory([{ question: '', answer: 'x', obra: null }])).toEqual([])
    expect(parseHistory([{ question: 'p', answer: 'x', obra: 'DEMASIADOLARGA' }])).toEqual([])
  })
})

describe('formatHistory', () => {
  it('bloque de conversación previa marcado como no fuente', () => {
    expect(formatHistory([prevB])).toBe(
      'CONVERSACIÓN PREVIA (solo para entender la pregunta; no es una fuente):\nUsuario: ¿Por qué se atrasó la obra B?\nAsistente: Por lluvia [1] y concreto [2].'
    )
    expect(formatHistory([])).toBe('')
  })
})
