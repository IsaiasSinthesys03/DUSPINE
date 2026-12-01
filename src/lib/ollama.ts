import 'server-only'

// Cliente HTTP de Ollama local (docs/02_ARQUITECTURA.md §5). Ningún dato sale de la laptop.

export const EMBEDDING_DIMENSIONS = 1024
/** Tope de tokens de salida del chat (el prompt pide máximo 80 palabras). */
export const CHAT_NUM_PREDICT = 220
export const CHAT_KEEP_ALIVE = '30m'

export class OllamaUnavailableError extends Error {
  constructor(cause?: unknown) {
    super(`No se pudo conectar con Ollama en ${ollamaHost()}. Ejecuta "ollama serve".`)
    this.name = 'OllamaUnavailableError'
    this.cause = cause
  }
}

export class OllamaTimeoutError extends Error {
  constructor(ms: number) {
    super(`Ollama no respondió en ${ms} ms`)
    this.name = 'OllamaTimeoutError'
  }
}

export class OllamaModelMissingError extends Error {
  readonly model: string
  constructor(model: string) {
    super(`Falta el modelo ${model}. Ejecuta "ollama pull ${model}".`)
    this.name = 'OllamaModelMissingError'
    this.model = model
  }
}

export class EmbeddingDimensionError extends Error {
  constructor(received: number) {
    super(
      `El modelo de embeddings devolvió ${received} dimensiones; se esperaban ${EMBEDDING_DIMENSIONS}. Revisa OLLAMA_EMBED_MODEL`
    )
    this.name = 'EmbeddingDimensionError'
  }
}

export function ollamaBaseUrl(): string {
  return (process.env.OLLAMA_BASE_URL || 'http://localhost:11434').replace(/\/+$/, '')
}

/** "localhost:11434", para los mensajes de error. */
export function ollamaHost(): string {
  try {
    return new URL(ollamaBaseUrl()).host
  } catch {
    return ollamaBaseUrl()
  }
}

export function chatModel(): string {
  return process.env.OLLAMA_CHAT_MODEL || 'qwen3:1.7b'
}

/**
 * Valor de `think` para el chat: false en modelos Qwen3 híbridos (qwen3:1.7b, qwen3:8b…),
 * que aceptan desactivar el razonamiento; undefined (no se envía) en las variantes
 * "instruct" (no razonan) y "thinking" (no se puede desactivar) y en otros modelos.
 */
export function thinkParamFor(model: string): false | undefined {
  if (!/^qwen3:/i.test(model)) return undefined
  if (/instruct|thinking/i.test(model)) return undefined
  return false
}

export function embedModel(): string {
  return process.env.OLLAMA_EMBED_MODEL || 'qwen3-embedding:0.6b'
}

async function postJson(path: string, body: unknown, model: string, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  let res: Response
  try {
    res = await fetch(`${ollamaBaseUrl()}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
  } catch (err) {
    if (controller.signal.aborted) throw new OllamaTimeoutError(timeoutMs)
    throw new OllamaUnavailableError(err)
  } finally {
    clearTimeout(timer)
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    if (res.status === 404 && /not found/i.test(text)) throw new OllamaModelMissingError(model)
    throw new Error(`Ollama respondió HTTP ${res.status}: ${text.slice(0, 200)}`)
  }
  return res.json()
}

export async function ollamaEmbed(
  inputs: string[],
  model = embedModel(),
  timeoutMs = 60000
): Promise<number[][]> {
  const data = (await postJson('/api/embed', { model, input: inputs }, model, timeoutMs)) as {
    embeddings?: number[][]
  }
  const embeddings = data.embeddings ?? []
  for (const v of embeddings) {
    if (v.length !== EMBEDDING_DIMENSIONS) throw new EmbeddingDimensionError(v.length)
  }
  return embeddings
}

export async function ollamaChat(opts: {
  system: string
  user: string
  model?: string
  timeoutMs?: number
  /** Tokens máximos de la respuesta; por omisión CHAT_NUM_PREDICT (el asistente lo ajusta por nivel de detalle) */
  numPredict?: number
  /** Penalización de repeticiones de Ollama (1 = sin penalización); solo se envía si se indica */
  repeatPenalty?: number
}): Promise<{ content: string; ms: number; tokensIn?: number; tokensOut?: number }> {
  const model = opts.model ?? chatModel()
  const timeoutMs = opts.timeoutMs ?? Number(process.env.ASSISTANT_TIMEOUT_MS || 90000)
  const t0 = performance.now()
  const data = (await postJson(
    '/api/chat',
    {
      model,
      stream: false,
      // think: false solo en modelos Qwen3 híbridos (p. ej. qwen3:1.7b); las variantes
      // instruct no razonan y no lo reciben (02_ARQUITECTURA.md §5)
      ...(thinkParamFor(model) === undefined ? {} : { think: thinkParamFor(model) }),
      keep_alive: CHAT_KEEP_ALIVE, // el modelo se queda en memoria entre preguntas
      options: {
        temperature: 0.2,
        num_ctx: 4096,
        num_predict: opts.numPredict ?? CHAT_NUM_PREDICT,
        ...(opts.repeatPenalty === undefined ? {} : { repeat_penalty: opts.repeatPenalty }),
      },
      messages: [
        { role: 'system', content: opts.system },
        { role: 'user', content: opts.user },
      ],
    },
    model,
    timeoutMs
  )) as { message?: { content?: string }; prompt_eval_count?: number; eval_count?: number }

  return {
    content: data.message?.content ?? '',
    ms: Math.round((performance.now() - t0) * 100) / 100,
    tokensIn: data.prompt_eval_count,
    tokensOut: data.eval_count,
  }
}

export type OllamaStatus =
  | { state: 'ok'; models: string[] }
  | { state: 'missing'; missing: string[] }
  | { state: 'down' }

/** Compara los modelos instalados con los configurados (acepta "nombre" y "nombre:latest"). */
export function evaluateOllamaModels(installed: string[], required: string[]): OllamaStatus {
  const names = new Set(installed.flatMap((n) => [n, n.replace(/:latest$/, '')]))
  const missing = required.filter((m) => !names.has(m))
  return missing.length ? { state: 'missing', missing } : { state: 'ok', models: required }
}

export async function fetchOllamaStatus(timeoutMs = 1500): Promise<OllamaStatus> {
  try {
    const res = await fetch(`${ollamaBaseUrl()}/api/tags`, {
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    })
    if (!res.ok) return { state: 'down' }
    const data = (await res.json()) as { models?: { name: string }[] }
    return evaluateOllamaModels(
      (data.models ?? []).map((m) => m.name),
      [chatModel(), embedModel()]
    )
  } catch {
    return { state: 'down' }
  }
}
