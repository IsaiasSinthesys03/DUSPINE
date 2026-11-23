import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  EmbeddingDimensionError,
  evaluateOllamaModels,
  fetchOllamaStatus,
  ollamaEmbed,
  OllamaModelMissingError,
  OllamaUnavailableError,
} from '@/lib/ollama'

afterEach(() => vi.unstubAllGlobals())

describe('evaluateOllamaModels', () => {
  const required = ['qwen3:4b', 'qwen3-embedding:0.6b']

  it('ok cuando están los dos modelos', () => {
    expect(evaluateOllamaModels(['qwen3:4b', 'qwen3-embedding:0.6b'], required).state).toBe('ok')
  })

  it('reporta el modelo faltante', () => {
    expect(evaluateOllamaModels(['qwen3:4b'], required)).toEqual({ state: 'missing', missing: ['qwen3-embedding:0.6b'] })
  })

  it('acepta el sufijo :latest', () => {
    expect(evaluateOllamaModels(['bge-m3:latest'], ['bge-m3']).state).toBe('ok')
  })
})

describe('fetchOllamaStatus', () => {
  it('devuelve down si Ollama no responde', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    expect(await fetchOllamaStatus(100)).toEqual({ state: 'down' })
  })
})

describe('ollamaEmbed', () => {
  it('lanza EmbeddingDimensionError si el vector no tiene 1024 dimensiones', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ embeddings: [[0.1, 0.2]] })))
    await expect(ollamaEmbed(['hola'])).rejects.toBeInstanceOf(EmbeddingDimensionError)
  })

  it('lanza OllamaModelMissingError ante 404 "model not found"', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"error":"model \\"x\\" not found"}', { status: 404 })))
    await expect(ollamaEmbed(['hola'], 'x')).rejects.toBeInstanceOf(OllamaModelMissingError)
  })

  it('lanza OllamaUnavailableError si no conecta', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    await expect(ollamaEmbed(['hola'])).rejects.toBeInstanceOf(OllamaUnavailableError)
  })
})
