import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/supabase'
import { warmUpSearch, WARMUP_MATCH_COUNT } from '@/features/documentos/warmup'

// Búsqueda de calentamiento al terminar de procesar documentos (Hito 2).

function fakeClient(opts: { sample?: string | null; sampleError?: boolean; rpcError?: boolean; throws?: boolean; searchMs?: number }) {
  const calls: { table?: string; rpc?: { name: string; args: unknown } } = {}
  const chain = {
    select: () => chain,
    eq: () => chain,
    limit: () => chain,
    maybeSingle: async () => {
      if (opts.throws) throw new Error('fetch failed')
      return opts.sampleError ? { data: null, error: { message: 'x' } } : { data: opts.sample === null ? null : { embedding: opts.sample ?? '[0.1,0.2]' }, error: null }
    },
  }
  const client = {
    from: (t: string) => {
      calls.table = t
      return chain
    },
    rpc: async (name: string, args: unknown) => {
      calls.rpc = { name, args }
      return opts.rpcError ? { data: null, error: { message: 'x' } } : { data: { search_ms: opts.searchMs ?? 3.5, chunks: [] }, error: null }
    },
  }
  return { client: client as unknown as SupabaseClient<Database>, calls }
}

describe('warmUpSearch', () => {
  it('busca con el vector de un fragmento existente, sin filtro de obra, y devuelve search_ms', async () => {
    const { client, calls } = fakeClient({ sample: '[0.5,0.5]', searchMs: 412.3 })
    expect(await warmUpSearch(client, 'org')).toBe(412.3)
    expect(calls.table).toBe('document_chunks')
    expect(calls.rpc).toEqual({ name: 'match_document_chunks_timed', args: { query_embedding: '[0.5,0.5]', match_count: WARMUP_MATCH_COUNT } })
  })
  it('sin fragmentos no busca', async () => {
    const { client, calls } = fakeClient({ sample: null })
    expect(await warmUpSearch(client, 'org')).toBeNull()
    expect(calls.rpc).toBeUndefined()
  })
  it('nunca lanza: errores de consulta, de la RPC o de red devuelven null', async () => {
    expect(await warmUpSearch(fakeClient({ sampleError: true }).client, 'org')).toBeNull()
    expect(await warmUpSearch(fakeClient({ rpcError: true }).client, 'org')).toBeNull()
    expect(await warmUpSearch(fakeClient({ throws: true }).client, 'org')).toBeNull()
  })
})
