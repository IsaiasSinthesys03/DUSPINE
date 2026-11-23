import 'server-only'
import { EMBEDDING_DIMENSIONS, EmbeddingDimensionError, embedModel, ollamaEmbed } from '@/lib/ollama'

// Embeddings con Ollama local (qwen3-embedding:0.6b, 1024 dimensiones).

export const EMBED_BATCH_SIZE = 16

/** Instrucción de Qwen3-Embedding para preguntas; los documentos se envían sin instrucción. */
export const QUERY_INSTRUCTION =
  'Instruct: Dada una pregunta sobre una obra de construcción, recupera los fragmentos de documentos que la responden\nQuery: '

export async function embedTexts(texts: string[]): Promise<number[][]> {
  const vectors: number[][] = []
  for (let i = 0; i < texts.length; i += EMBED_BATCH_SIZE) {
    const batch = texts.slice(i, i + EMBED_BATCH_SIZE)
    const result = await ollamaEmbed(batch)
    if (result.length !== batch.length) {
      throw new Error(`Ollama devolvió ${result.length} embeddings para ${batch.length} textos`)
    }
    for (const v of result) {
      if (v.length !== EMBEDDING_DIMENSIONS) throw new EmbeddingDimensionError(v.length)
    }
    vectors.push(...result)
  }
  return vectors
}

/** La instrucción solo aplica a Qwen3-Embedding; otros modelos (p. ej. bge-m3) reciben la pregunta tal cual. */
export function formatQuery(question: string, model = embedModel()): string {
  return /qwen3-embedding/i.test(model) ? `${QUERY_INSTRUCTION}${question}` : question
}

export async function embedQuery(question: string): Promise<number[]> {
  const [vector] = await embedTexts([formatQuery(question)])
  return vector
}

/** Formato de texto que acepta pgvector: "[0.1,0.2,...]". */
export function toPgVector(v: number[]): string {
  return `[${v.join(',')}]`
}
