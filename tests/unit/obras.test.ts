import { describe, expect, it } from 'vitest'
import { fieldErrors, obraSchema, obraUpdateSchema, phaseLabel } from '@/features/obras/schemas'
import { projectCostSummary, removalBlocker } from '@/features/obras/costs'

const valid = { code: 'd', name: 'Bodega Kanasín', location: '', startDate: '', endDate: '', phase: '', contingencyBudget: '1500000' }

describe('obraSchema', () => {
  it('convierte la clave a mayúsculas y los campos vacíos a undefined', () => {
    const r = obraSchema.parse(valid)
    expect(r).toEqual({ code: 'D', name: 'Bodega Kanasín', contingencyBudget: 1500000 })
  })

  it.each([['D-1'], ['ABCDEFGHI'], [''], ['D 1']])('clave inválida "%s"', (code) => {
    const r = obraSchema.safeParse({ ...valid, code })
    expect(r.success).toBe(false)
    expect(fieldErrors(r.error!).code).toBeDefined()
  })

  it('fin antes del inicio es inválido y el error va en endDate', () => {
    const r = obraSchema.safeParse({ ...valid, startDate: '2026-12-01', endDate: '2026-11-30' })
    expect(r.success).toBe(false)
    expect(fieldErrors(r.error!)).toEqual({ endDate: 'La fecha de fin debe ser igual o posterior al inicio' })
  })

  it('fecha imposible es inválida', () => {
    expect(obraSchema.safeParse({ ...valid, startDate: '2026-02-30' }).success).toBe(false)
  })

  it('contingencia negativa y nombre corto', () => {
    const r = obraSchema.safeParse({ ...valid, name: 'AB', contingencyBudget: '-1' })
    expect(fieldErrors(r.error!)).toEqual({ name: 'Escribe al menos 3 caracteres', contingencyBudget: 'No puede ser negativo' })
  })

  it('fase válida y etiqueta en español', () => {
    expect(obraSchema.parse({ ...valid, phase: 'CIMENTACION' }).phase).toBe('CIMENTACION')
    expect(phaseLabel('CIMENTACION')).toBe('Cimentación')
    expect(phaseLabel(null)).toBe('—')
    expect(obraSchema.safeParse({ ...valid, phase: 'OTRA' }).success).toBe(false)
  })

  it('la edición ignora la clave', () => {
    const r = obraUpdateSchema.parse({ ...valid, code: 'ZZ' })
    expect(r).not.toHaveProperty('code')
  })
})

describe('projectCostSummary', () => {
  it('abiertas en riesgo, cerradas ejercido, rechazadas no suman', () => {
    const s = projectCostSummary(1_500_000, [
      { status: 'OPEN', estimatedCost: 100_000.5, actualCost: null },
      { status: 'IN_REVIEW', estimatedCost: 12_300, actualCost: null },
      { status: 'CLOSED', estimatedCost: 50_000, actualCost: 46_000 },
      { status: 'CLOSED', estimatedCost: 50_000, actualCost: null },
      { status: 'REJECTED', estimatedCost: 999_999, actualCost: 999_999 },
    ])
    expect(s).toEqual({ contingency: 1_500_000, atRisk: 112_300.5, spent: 46_000, available: 1_454_000 })
  })

  it('sin incidencias', () => {
    expect(projectCostSummary(0, [])).toEqual({ contingency: 0, atRisk: 0, spent: 0, available: 0 })
  })
})

describe('removalBlocker', () => {
  it('bloquea si hay incidencias asignadas abiertas', () => {
    expect(removalBlocker(0)).toBeNull()
    expect(removalBlocker(1)).toBe('No se puede quitar: tiene 1 incidencia asignada abierta en esta obra')
    expect(removalBlocker(2)).toBe('No se puede quitar: tiene 2 incidencias asignadas abiertas en esta obra')
  })
})
