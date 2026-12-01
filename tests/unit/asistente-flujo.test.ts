import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Integración de askAssistant con Ollama simulado (fetch mock) y Supabase simulado.
// docs/modulos/M5_ASISTENTE_IA.md §6: similitud baja (sin modelo), timeout (respaldo) y normal.

const PROJECT_B = '00000000-0000-0000-0000-0000000000b0'
const CHUNKS = [
  { chunk_id: '00000000-0000-0000-0000-000000000c01', file_name: 'ObraB_Reporte_Sem12.pdf', page_number: 2, similarity: 0.63, content: 'Causas acumuladas: lluvia y concreto.' },
  { chunk_id: '00000000-0000-0000-0000-000000000c02', file_name: 'ObraB_Bitacora_Sem08.pdf', page_number: 1, similarity: 0.55, content: 'Entrega de 40% del concreto.' },
  { chunk_id: '00000000-0000-0000-0000-000000000c03', file_name: 'ObraB_Bitacora_Sem06.pdf', page_number: 1, similarity: 0.52, content: 'Lluvias de 3 días.' },
]

const state = { rpcChunks: CHUNKS, rpcArgs: null as unknown, logs: [] as string[] }

// Constructor encadenable mínimo de supabase-js
function builder(table: string) {
  let filters: Record<string, unknown> = {}
  const result = () => {
    if (table === 'document_chunks' && filters.head) return { count: 120, data: null, error: null }
    if (table === 'projects') return { data: [{ id: PROJECT_B, code: 'B', name: 'Puente vehicular Periférico km 12' }], error: null }
    if (table === 'document_chunks') {
      return {
        data: CHUNKS.map((c) => ({ id: c.chunk_id, page_number: c.page_number, content: c.content, document: { file_name: c.file_name } })),
        error: null,
      }
    }
    return { data: null, error: null }
  }
  const b: Record<string, unknown> = {
    select: (_: string, opts?: { head?: boolean }) => {
      if (opts?.head) filters = { ...filters, head: true }
      return b
    },
    eq: () => b,
    in: () => b,
    order: () => b,
    limit: () => b,
    insert: () => b,
    maybeSingle: async () => {
      const r = result()
      return { ...r, data: Array.isArray(r.data) ? r.data[0] ?? null : r.data }
    },
    then: (res: (v: unknown) => unknown) => Promise.resolve(result()).then(res),
  }
  return b
}

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: builder,
    rpc: async (_name: string, args: unknown) => {
      state.rpcArgs = args
      return { data: { search_ms: 12.5, chunks: state.rpcChunks }, error: null }
    },
  }),
}))
vi.mock('@/lib/auth/permissions', async () => {
  const caps = await import('@/lib/auth/capabilities')
  return {
    PermissionError: caps.PermissionError,
    requirePermission: async () => ({ userId: 'u', organizationId: 'org', capabilities: ['asistente.usar'] }),
  }
})
vi.mock('@/features/metricas/log-usage', () => ({
  logUsage: async (e: { taskType: string; model: string }) => {
    state.logs.push(`${e.taskType}:${e.model}`)
  },
}))

const vec = Array.from({ length: 1024 }, () => 0.01)
let chatBehavior: 'ok' | 'timeout' = 'ok'

function mockOllama() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/api/embed')) return Response.json({ embeddings: [vec] })
      if (url.endsWith('/api/chat')) {
        if (chatBehavior === 'timeout') {
          // Simula el AbortController del timeout
          return new Promise((_, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new DOMException('abort', 'AbortError')))
          })
        }
        return Response.json({
          message: { content: '<think>x</think>La obra B se atrasó por lluvia [1] y concreto [2].' },
          prompt_eval_count: 900,
          eval_count: 40,
        })
      }
      throw new Error(`fetch inesperado: ${url}`)
    })
  )
}

const { askAssistant } = await import('@/features/asistente/actions')

beforeEach(() => {
  state.rpcChunks = CHUNKS
  state.rpcArgs = null
  state.logs = []
  chatBehavior = 'ok'
  process.env.ASSISTANT_TIMEOUT_MS = '90000'
  mockOllama()
})
afterEach(() => vi.unstubAllGlobals())

describe('askAssistant (integración con mocks)', () => {
  it('flujo normal: respuesta del modelo limpia, fuentes de la búsqueda y filtro de la obra detectada', async () => {
    const r = await askAssistant({ question: '¿Por qué se atrasó la obra B?' })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.answer).toBe('La obra B se atrasó por lluvia [1] y concreto [2].')
    expect(r.usedFallback).toBe(false)
    expect(r.noContext).toBe(false)
    expect(r.filter).toMatchObject({ code: 'B', origin: 'detectada' })
    expect(state.rpcArgs).toMatchObject({ match_count: 6, filter_project_id: PROJECT_B }) // fase 19: TOP_K = 6
    expect(r.sources.map((s) => s.documentName)).toEqual(CHUNKS.map((c) => c.file_name))
    expect(r.timings.searchMs).toBe(12.5)
    expect(r.timings.searchWithinTarget).toBe(true)
    expect(r.timings.llmMs).not.toBeNull()
    await new Promise((res) => setTimeout(res, 0))
    expect(state.logs).toEqual(
      expect.arrayContaining(['query_embedding:qwen3-embedding:0.6b', 'vector_search:pgvector', 'network_roundtrip:supabase', expect.stringMatching(/^chat:/)])
    )
  })

  it('similitud baja: respuesta fija y sin llamar al modelo', async () => {
    state.rpcChunks = CHUNKS.map((c) => ({ ...c, similarity: 0.2 }))
    const r = await askAssistant({ question: '¿Qué temperatura hay en Mérida?' })
    expect(r.ok && r.noContext).toBe(true)
    if (!r.ok) return
    expect(r.answer).toBe('No encontré información sobre eso en los documentos cargados.')
    expect(r.sources).toEqual([])
    expect(r.timings.llmMs).toBeNull()
    expect(r.filter).toBeNull()
    expect(state.rpcArgs).toMatchObject({ filter_project_id: undefined })
    const fetchMock = vi.mocked(fetch)
    expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith('/api/chat'))).toBe(false)
  })

  it('timeout del modelo: usa el respaldo con sus fuentes', async () => {
    chatBehavior = 'timeout'
    process.env.ASSISTANT_TIMEOUT_MS = '50'
    const r = await askAssistant({ question: '¿Por qué se atrasó la obra B?' })
    expect(r.ok && r.usedFallback).toBe(true)
    if (!r.ok) return
    expect(r.answer).toMatch(/^La obra B se atrasó por cuatro causas/)
    expect(r.sources.map((s) => `${s.documentName}#${s.page}`)).toEqual([
      'ObraB_Bitacora_Sem06.pdf#1',
      'ObraB_Bitacora_Sem08.pdf#1',
      'ObraB_Oficio_CambioEstribo.txt#1',
    ])
  })

  it('timeout sin respaldo: mensaje de error', async () => {
    chatBehavior = 'timeout'
    process.env.ASSISTANT_TIMEOUT_MS = '50'
    const r = await askAssistant({ question: '¿Cuántos fierreros hubo en la obra B en la semana 9?' })
    expect(r).toEqual({ ok: false, error: 'El modelo local no respondió en 0 segundos. Intenta de nuevo o revisa que Ollama esté encendido.' })
  })

  it('valida la pregunta (3 a 500 caracteres)', async () => {
    expect(await askAssistant({ question: ' a ' })).toEqual({ ok: false, error: 'Escribe una pregunta de 3 a 500 caracteres' })
    expect(await askAssistant({ question: 'x'.repeat(501) })).toEqual({ ok: false, error: 'Escribe una pregunta de 3 a 500 caracteres' })
  })
})
