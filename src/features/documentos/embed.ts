import 'server-only'
import { EMBEDDING_DIMENSIONS, EmbeddingDimensionError, ollamaEmbed } from '@/lib/ollama'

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

export async function embedQuery(question: string): Promise<number[]> {
  const [vector] = await embedTexts([`${QUERY_INSTRUCTION}${question}`])
  return vector
}

/** Formato de texto que acepta pgvector: "[0.1,0.2,...]". */
export function toPgVector(v: number[]): string {
  return `[${v.join(',')}]`
}
