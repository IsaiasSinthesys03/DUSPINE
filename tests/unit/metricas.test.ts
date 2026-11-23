import { afterEach, describe, expect, it, vi } from 'vitest'
import { timed } from '@/lib/timing'
import {
  aggregateUsage,
  chartSeries,
  isLocalModel,
  parseRange,
  rangeStart,
  toCsv,
  type UsageRow,
} from '@/features/metricas/aggregate'

const row = (taskType: string, latencyMs: number, createdAt: string, model = 'regla'): UsageRow => ({
  id: `${taskType}-${createdAt}`,
  createdAt,
  taskType,
  model,
  latencyMs,
  success: true,
  usedFallback: false,
  user: 'gerente@duspine.test',
})

describe('timed', () => {
  it('mide una espera simulada de 50 ms (±10)', async () => {
    // Reloj simulado: con temporizadores reales, Windows retrasa setTimeout bajo carga
    vi.useFakeTimers({ toFake: ['setTimeout', 'performance'] })
    const pending = timed(() => new Promise<string>((r) => setTimeout(() => r('ok'), 50)))
    await vi.advanceTimersByTimeAsync(50)
    const { result, ms } = await pending
    vi.useRealTimers()
    expect(result).toBe('ok')
    expect(ms).toBeGreaterThanOrEqual(40)
    expect(ms).toBeLessThanOrEqual(60)
    expect(ms).toBe(Math.round(ms * 100) / 100)
  })
})

describe('aggregateUsage', () => {
  const rows = [
    row('risk_rule', 3, '2026-11-23T10:00:00Z'),
    row('risk_rule', 9.1, '2026-11-23T10:01:00Z'),
    row('risk_rule', 4.2, '2026-11-23T10:02:00Z'),
    row('vector_search', 250, '2026-11-23T10:00:00Z', 'pgvector'),
    row('vector_search', 210, '2026-11-23T10:05:00Z', 'pgvector'),
    row('network_roundtrip', 900, '2026-11-23T10:00:00Z', 'supabase'),
  ]
  const stats = aggregateUsage(rows)
  const by = (t: string) => stats.find((s) => s.taskType === t)!

  it('cuenta, promedia, máximo y último por fecha', () => {
    expect(by('risk_rule')).toMatchObject({ count: 3, avgMs: 5.43, maxMs: 9.1, lastMs: 4.2, withinTarget: true })
  })

  it('insignia roja si el promedio ≥ 200 ms', () => {
    expect(by('vector_search')).toMatchObject({ count: 2, avgMs: 230, withinTarget: false })
  })

  it('network_roundtrip no tiene meta aunque pase de 200 ms', () => {
    expect(by('network_roundtrip')).toMatchObject({ count: 1, hasTarget: false, withinTarget: null })
  })

  it('operaciones sin registros aparecen en 0', () => {
    expect(by('chat')).toMatchObject({ count: 0, avgMs: null, lastMs: null })
    expect(stats.map((s) => s.taskType)).toEqual([
      'risk_rule', 'vector_search', 'query_embedding', 'chat', 'document_processing', 'network_roundtrip',
    ])
  })

  it('la gráfica toma solo la regla y la búsqueda, últimas 20 en orden', () => {
    const many = Array.from({ length: 25 }, (_, i) => row('risk_rule', i, `2026-11-23T10:${String(i).padStart(2, '0')}:00Z`))
    const pts = chartSeries([...many, ...rows.filter((r) => r.taskType === 'network_roundtrip')])
    expect(pts).toHaveLength(20)
    expect(pts[0].regla).toBe(5)
    expect(pts[19].regla).toBe(24)
    expect(pts.every((p) => p.busqueda === null)).toBe(true)
  })
})

describe('isLocalModel', () => {
  it.each([
    ['regla', 'risk_rule'],
    ['pgvector', 'vector_search'],
    ['respaldo-json', 'chat'],
    ['qwen3:1.7b', 'chat'],
    ['qwen3-embedding:0.6b', 'document_processing'],
    ['supabase', 'network_roundtrip'],
  ])('%s en %s es local', (m, t) => expect(isLocalModel(m, t)).toBe(true))

  it.each([
    ['gpt-4o-mini', 'chat'],
    ['claude-3-haiku', 'chat'],
    ['text-embedding-3-small', 'query_embedding'],
    ['supabase', 'chat'], // supabase solo vale para network_roundtrip
  ])('%s en %s no es local', (m, t) => expect(isLocalModel(m, t)).toBe(false))
})

describe('rango', () => {
  it('parseRange usa "hoy" por omisión', () => {
    expect(parseRange(undefined)).toBe('hoy')
    expect(parseRange('7d')).toBe('7d')
    expect(parseRange('otro')).toBe('hoy')
  })

  it('"hoy" empieza a medianoche de la Ciudad de México', () => {
    expect(rangeStart('hoy', new Date('2026-11-23T11:00:00Z'))).toBe('2026-11-23T06:00:00.000Z')
    expect(rangeStart('hoy', new Date('2026-11-23T03:00:00Z'))).toBe('2026-11-22T06:00:00.000Z')
    expect(rangeStart('todo')).toBeNull()
  })
})

describe('toCsv', () => {
  it('UTF-8 con BOM, encabezados con acentos y celdas escapadas', () => {
    const csv = toCsv([{ ...row('vector_search', 1.95, '2026-11-23T10:00:00Z', 'pgvector'), user: 'Pérez, "Juan"' }])
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    const [header, line] = csv.slice(1).split('\r\n')
    expect(header).toBe('fecha,operación,modelo,ms,éxito,respaldo,usuario')
    expect(line).toBe('2026-11-23T10:00:00Z,Búsqueda de fragmentos,pgvector,1.95,sí,no,"Pérez, ""Juan"""')
  })
})

describe('logUsage', () => {
  afterEach(() => {
    vi.resetModules()
    vi.doUnmock('@/lib/supabase/server')
    vi.doUnmock('@/lib/auth/permissions')
  })

  it('no lanza si la inserción falla', async () => {
    vi.doMock('@/lib/auth/permissions', () => ({
      getCurrentUserContext: async () => ({ organizationId: 'o', userId: 'u' }),
    }))
    vi.doMock('@/lib/supabase/server', () => ({
      createClient: async () => ({ from: () => ({ insert: async () => ({ error: { message: 'RLS' } }) }) }),
    }))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { logUsage } = await import('@/features/metricas/log-usage')
    await expect(logUsage({ taskType: 'risk_rule', model: 'regla', latencyMs: 1, success: true })).resolves.toBeUndefined()
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('no lanza si el cliente explota', async () => {
    vi.doMock('@/lib/auth/permissions', () => ({
      getCurrentUserContext: async () => {
        throw new Error('sin sesión')
      },
    }))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { logUsage } = await import('@/features/metricas/log-usage')
    await expect(logUsage({ taskType: 'chat', model: 'qwen3:1.7b', latencyMs: 1, success: false })).resolves.toBeUndefined()
    warn.mockRestore()
  })
})
