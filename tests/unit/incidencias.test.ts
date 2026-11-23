import { describe, expect, it } from 'vitest'
import { allowedTransitions, findTransition, NEEDS_SOLUTION_PHOTO, type IncidentStatus } from '@/features/incidencias/transitions'
import { commentSchema, fieldErrors, incidentCreateSchema, statusChangeSchema, todayMx } from '@/features/incidencias/schemas'
import { effectiveMias, filtersToQuery, parseIncidentFilters } from '@/features/incidencias/filters'
import { describeEvent } from '@/features/incidencias/history'
import { rejectPanelConflicts } from '@/features/carga/panel-conflicts'

const actions = (from: IncidentStatus, who: { canManage: boolean; isAssignee: boolean; hasSolutionPhoto: boolean }) =>
  allowedTransitions(from, who).map((t) => `${t.action}${t.disabledReason ? '(off)' : ''}`)

describe('allowedTransitions', () => {
  const manage = { canManage: true, isAssignee: false, hasSolutionPhoto: true }
  const assignee = { canManage: false, isAssignee: true, hasSolutionPhoto: true }
  const other = { canManage: false, isAssignee: false, hasSolutionPhoto: true }

  it.each([
    ['OPEN', ['enviar_revision', 'rechazar']],
    ['IN_REVIEW', ['cerrar', 'devolver', 'rechazar']],
    ['CLOSED', ['reabrir']],
    ['REJECTED', ['reabrir']],
  ] as const)('gestión desde %s', (from, expected) => {
    expect(actions(from, manage)).toEqual(expected)
  })

  it('el asignado solo envía a revisión, y solo desde Abierta', () => {
    expect(actions('OPEN', assignee)).toEqual(['enviar_revision'])
    for (const s of ['IN_REVIEW', 'CLOSED', 'REJECTED'] as const) expect(actions(s, assignee)).toEqual([])
  })

  it('quien no gestiona ni está asignado no tiene acciones', () => {
    for (const s of ['OPEN', 'IN_REVIEW', 'CLOSED', 'REJECTED'] as const) expect(actions(s, other)).toEqual([])
  })

  it('sin foto de solución, "Enviar a revisión" queda deshabilitada con el motivo', () => {
    const t = allowedTransitions('OPEN', { ...manage, hasSolutionPhoto: false })
    expect(t[0]).toMatchObject({ action: 'enviar_revision', disabledReason: NEEDS_SOLUTION_PHOTO })
    expect(t[1].disabledReason).toBeUndefined()
  })

  it('motivos y costo real', () => {
    expect(findTransition('OPEN', 'REJECTED')!.needsReason).toBe(true)
    expect(findTransition('IN_REVIEW', 'OPEN')!.needsReason).toBe(true)
    expect(findTransition('CLOSED', 'OPEN')!.needsReason).toBe(true)
    expect(findTransition('IN_REVIEW', 'CLOSED')).toMatchObject({ needsReason: false, allowsActualCost: true })
    expect(findTransition('OPEN', 'CLOSED')).toBeNull()
    expect(findTransition('REJECTED', 'CLOSED')).toBeNull()
  })
})

describe('incidentCreateSchema', () => {
  const base = {
    projectId: '483f5ccd-35b0-4675-a355-107e028a9142',
    category: 'SEGURIDAD',
    priority: 'NORMAL',
    title: 'Fuga en cimbra',
    description: 'Eje 4',
    occurredOn: '2026-11-20',
    locationNote: '',
    estimatedCost: '',
  }

  it('válida; vacíos a undefined', () => {
    const r = incidentCreateSchema.parse(base)
    expect(r.locationNote).toBeUndefined()
    expect(r.estimatedCost).toBeUndefined()
  })

  it('errores por campo', () => {
    const r = incidentCreateSchema.safeParse({
      ...base, title: 'ab', description: 'x'.repeat(1001), estimatedCost: '-5', occurredOn: '2999-01-01', projectId: '',
    })
    expect(fieldErrors(r.error!)).toEqual({
      projectId: 'Elige la obra',
      title: 'Escribe al menos 3 caracteres',
      description: 'Máximo 1000 caracteres',
      occurredOn: 'La fecha no puede ser futura',
      estimatedCost: 'No puede ser negativo',
    })
  })

  it('hoy en la Ciudad de México', () => {
    expect(todayMx(new Date('2026-11-24T03:00:00Z'))).toBe('2026-11-23')
    expect(todayMx(new Date('2026-11-24T07:00:00Z'))).toBe('2026-11-24')
  })
})

describe('statusChangeSchema y commentSchema', () => {
  it('motivo de 5 a 500 caracteres', () => {
    expect(statusChangeSchema.safeParse({ to: 'REJECTED', reason: 'no' }).success).toBe(false)
    expect(statusChangeSchema.parse({ to: 'REJECTED', reason: '  Duplicada  ' }).reason).toBe('Duplicada')
    expect(statusChangeSchema.parse({ to: 'CLOSED', actualCost: '7900' }).actualCost).toBe(7900)
  })
  it('comentario', () => {
    expect(commentSchema.safeParse('   ').success).toBe(false)
    expect(commentSchema.parse(' Listo ')).toBe('Listo')
  })
})

describe('parseIncidentFilters', () => {
  it('valores inválidos → por omisión', () => {
    expect(parseIncidentFilters({ estado: 'x', prioridad: 'z', obra: 'b-1', pagina: '-3', asignado: 'otro' })).toEqual({
      q: '', obra: '', estado: 'abiertas', prioridad: '', categoria: '', asignado: '', mias: null, page: 1,
    })
  })
  it('valores válidos', () => {
    const f = parseIncidentFilters({ estado: 'CLOSED', obra: 'B', prioridad: 'CRITICAL', mias: '1', pagina: '2', asignado: 'yo' })
    expect(f).toMatchObject({ estado: 'CLOSED', obra: 'B', prioridad: 'CRITICAL', mias: true, page: 2, asignado: 'yo' })
    expect(filtersToQuery(f, { pagina: '3' })).toBe('?obra=B&estado=CLOSED&prioridad=CRITICAL&asignado=yo&mias=1&pagina=3')
  })
  it('"Solo mías" por omisión para el cabo', () => {
    const f = parseIncidentFilters({})
    expect(effectiveMias(f, false)).toBe(true)
    expect(effectiveMias(f, true)).toBe(false)
    expect(effectiveMias(parseIncidentFilters({ mias: '0' }), false)).toBe(false)
  })
})

describe('describeEvent', () => {
  const names = (id: string) => ({ u1: 'Luis Canul' })[id] ?? '—'
  it.each([
    [{ eventType: 'creada', fromValue: null, toValue: null, note: null }, 'Ana registró la incidencia'],
    [{ eventType: 'estado', fromValue: 'OPEN', toValue: 'REJECTED', note: 'Duplicada' }, 'Ana cambió el estado de Abierta a Rechazada. Motivo: Duplicada'],
    [{ eventType: 'asignada', fromValue: null, toValue: 'u1', note: null }, 'Ana asignó a Luis Canul'],
    [{ eventType: 'asignada', fromValue: 'u1', toValue: null, note: null }, 'Ana quitó la asignación'],
    [{ eventType: 'costo', fromValue: { estimado: 100, real: null }, toValue: { estimado: 100, real: 90 }, note: null }, 'Ana cambió los costos: real — → $90.00'],
    [{ eventType: 'foto', fromValue: null, toValue: { tipo: 'solucion' }, note: null }, 'Ana agregó una foto de la solución'],
    [{ eventType: 'comentario', fromValue: null, toValue: null, note: null }, 'Ana comentó'],
  ])('%o', (e, text) => {
    expect(describeEvent({ ...e, actor: 'Ana' }, names)).toBe(text)
  })
})

describe('rejectPanelConflicts', () => {
  it('las filas que coinciden con una incidencia del panel pasan a error', () => {
    const rows = [
      { fila: 2, code: 'B', occurredOn: '2026-11-20', title: 'Fuga en cimbra' },
      { fila: 3, code: 'B', occurredOn: '2026-11-20', title: 'Otra' },
      { fila: 4, code: 'A', occurredOn: '2026-11-20', title: 'Fuga en cimbra' },
    ]
    const r = rejectPanelConflicts(rows, [{ projectId: 'idB', occurredOn: '2026-11-20', title: 'Fuga en cimbra', label: 'B-21' }], new Map([['A', 'idA'], ['B', 'idB']]))
    expect(r.validas.map((x) => x.fila)).toEqual([3, 4])
    expect(r.errores).toEqual([
      { fila: 2, columna: 'titulo', motivo: 'Ya existe una incidencia registrada en el panel con ese título en esa fecha (B-21)' },
    ])
  })
})
