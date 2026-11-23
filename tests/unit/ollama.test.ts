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
  const required = ['qwen3:4b-instruct-2507-q4_K_M', 'qwen3-embedding:0.6b']

  it('ok cuando están los dos modelos', () => {
    expect(evaluateOllamaModels(['qwen3:4b-instruct-2507-q4_K_M', 'qwen3-embedding:0.6b'], required).state).toBe('ok')
  })

  it('reporta el modelo faltante', () => {
    expect(evaluateOllamaModels(['qwen3:4b-instruct-2507-q4_K_M'], required)).toEqual({ state: 'missing', missing: ['qwen3-embedding:0.6b'] })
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

describe('ollamaChat', () => {
  it('con el modelo instruct no envía think; envía keep_alive de 30 min y num_predict 220', async () => {
    const { ollamaChat } = await import('@/lib/ollama')
    const fetchMock = vi.fn(async () => Response.json({ message: { content: 'Respuesta' }, prompt_eval_count: 10, eval_count: 5 }))
    vi.stubGlobal('fetch', fetchMock)
    const r = await ollamaChat({ system: 'S', user: 'U', model: 'qwen3:4b-instruct-2507-q4_K_M' })
    const body = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body))
    expect(body).not.toHaveProperty('think')
    expect(body.messages[1].content).toBe('U')
    expect(body.keep_alive).toBe('30m')
    expect(body.options).toEqual({ temperature: 0.2, num_ctx: 4096, num_predict: 220 })
    expect(r).toMatchObject({ content: 'Respuesta', tokensIn: 10, tokensOut: 5 })
  })
})

describe('thinkParamFor', () => {
  it('false en Qwen3 híbridos; sin think en instruct, thinking y otros modelos', async () => {
    const { thinkParamFor } = await import('@/lib/ollama')
    expect(thinkParamFor('qwen3:1.7b')).toBe(false)
    expect(thinkParamFor('qwen3:4b-instruct-2507-q4_K_M')).toBeUndefined()
    expect(thinkParamFor('qwen3:4b-thinking-2507-q4_K_M')).toBeUndefined()
    expect(thinkParamFor('llama3.2:3b')).toBeUndefined()
  })

  it('qwen3:1.7b recibe think: false', async () => {
    const { ollamaChat } = await import('@/lib/ollama')
    const fetchMock = vi.fn(async () => Response.json({ message: { content: 'ok' } }))
    vi.stubGlobal('fetch', fetchMock)
    await ollamaChat({ system: 'S', user: 'U', model: 'qwen3:1.7b' })
    const body = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body))
    expect(body.think).toBe(false)
  })
})
