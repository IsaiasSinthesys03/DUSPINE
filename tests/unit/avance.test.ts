import { describe, expect, it } from 'vitest'
import { defaultWeek, previewRisk, type WeekRow } from '@/features/avance/preview'
import { groupByWeek } from '@/features/avance/gallery'
import { isProgressPhotoPath, progressCaptureSchema } from '@/features/avance/schemas'

// Programa de B del dataset (semanas 10 a 12)
const B: WeekRow[] = [
  { week: 10, weekStart: '2026-10-05', planned: 69, actual: 50 },
  { week: 11, weekStart: '2026-10-12', planned: 77, actual: 57 },
  { week: 12, weekStart: '2026-10-19', planned: 85, actual: 64 },
]

describe('previewRisk (usa evaluateRisk)', () => {
  it('B semana 12 con 76 → desviación 9.0, en plan', () => {
    expect(previewRisk(B, 'b', 12, 76, 10)).toMatchObject({ cutoffWeek: 12, deviation: 9, status: 'en_plan', warnings: ['El avance sube 19% en una semana'] })
  })
  it('B semana 12 con 64 (dataset) → 21.0, en riesgo', () => {
    expect(previewRisk(B, 'b', 12, 64, 10)).toMatchObject({ deviation: 21, status: 'riesgo' })
  })
  it('desviación exactamente 10 → en plan; 10.5 → en riesgo', () => {
    expect(previewRisk(B, 'b', 12, 75, 10).status).toBe('en_plan')
    expect(previewRisk(B, 'b', 12, 74.5, 10).status).toBe('riesgo')
  })
  it('advertencias: baja respecto a la semana anterior y subida de más de 15 puntos', () => {
    expect(previewRisk(B, 'b', 12, 55, 10).warnings).toEqual(['El avance es menor que el de la semana 11 (57%)'])
    expect(previewRisk(B, 'b', 12, 80, 10).warnings).toEqual(['El avance sube 23% en una semana'])
  })
})

describe('defaultWeek', () => {
  it('siguiente a la de corte; la de corte si es la última; la primera si no hay real', () => {
    expect(defaultWeek([...B, { week: 13, weekStart: '2026-10-26', planned: 90, actual: null }])).toBe(13)
    expect(defaultWeek(B)).toBe(12)
    expect(defaultWeek(B.map((w) => ({ ...w, actual: null })))).toBe(10)
    expect(defaultWeek([])).toBeNull()
  })
})

describe('groupByWeek', () => {
  it('agrupa capturas y fotos por semana; incluye semanas solo CSV', () => {
    const groups = groupByWeek(
      [
        { id: 'c1', week: 12, actual: 70, previous: 64, note: null, capturedBy: 'Ana', capturedAt: '2026-11-23T10:00:00Z' },
        { id: 'c2', week: 12, actual: 76, previous: 70, note: 'Corrección', capturedBy: 'Ana', capturedAt: '2026-11-23T11:00:00Z' },
      ],
      [
        { id: 'p1', captureId: 'c1', url: 'u1', caption: null },
        { id: 'p2', captureId: 'c2', url: 'u2', caption: 'Estribo' },
        { id: 'p3', captureId: 'c2', url: 'u3', caption: null },
      ],
      [
        { week: 11, weekStart: '2026-10-12', actual: 57, actualSource: 'csv' },
        { week: 12, weekStart: '2026-10-19', actual: 76, actualSource: 'panel' },
        { week: 13, weekStart: '2026-10-26', actual: null, actualSource: 'csv' },
      ]
    )
    expect(groups.map((g) => [g.week, g.source, g.captures.map((c) => c.id)])).toEqual([
      [12, 'panel', ['c2', 'c1']],
      [11, 'csv', []],
    ])
    expect(groups[0].captures[0].photos.map((p) => p.id)).toEqual(['p2', 'p3'])
  })
})

describe('progressCaptureSchema', () => {
  const base = {
    captureId: '11111111-2222-3333-4444-555555555555',
    projectId: '483f5ccd-35b0-4675-a355-107e028a9142',
    week: '12',
    actualProgress: '76',
    note: '',
    photos: [{ path: 'x'.repeat(20), size: 1000, width: 1600, height: 1200 }],
  }
  it('válida con 1 foto', () => {
    expect(progressCaptureSchema.parse(base)).toMatchObject({ week: 12, actualProgress: 76, note: undefined })
  })
  it('0 o 6 fotos, avance fuera de rango, 3 decimales', () => {
    expect(progressCaptureSchema.safeParse({ ...base, photos: [] }).error!.issues[0].message).toBe('Agrega al menos 1 foto de avance')
    expect(progressCaptureSchema.safeParse({ ...base, photos: Array(6).fill(base.photos[0]) }).error!.issues[0].message).toBe('Máximo 5 fotos')
    expect(progressCaptureSchema.safeParse({ ...base, actualProgress: '101' }).success).toBe(false)
    expect(progressCaptureSchema.safeParse({ ...base, actualProgress: '70.555' }).success).toBe(false)
  })
  it('isProgressPhotoPath', () => {
    const org = '00000000-0000-0000-0000-000000000001'
    const ok = `${org}/${base.projectId}/avance/12/${base.captureId}/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jpg`
    expect(isProgressPhotoPath(ok, org, base.projectId, 12, base.captureId)).toBe(true)
    expect(isProgressPhotoPath(ok, org, base.projectId, 11, base.captureId)).toBe(false)
  })
})
