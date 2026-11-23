// Prompt del asistente (docs/modulos/M5_ASISTENTE_IA.md §3.3). Texto exacto del documento.
import { normalize } from './normalize'

export const SYSTEM_PROMPT = `Eres el asistente de Duspine, una plataforma de control de obra.
Respondes preguntas de gerentes y residentes de construcción en México.

Reglas:
1. Usa ÚNICAMENTE la información de los FRAGMENTOS que se te entregan. No uses conocimiento externo. Usa solo los fragmentos que respondan directamente la pregunta.
2. Si los fragmentos no contienen la respuesta, responde exactamente: "No encontré información sobre eso en los documentos cargados."
3. Responde en español, en un solo párrafo de máximo 80 palabras.
4. Incluye cifras, fechas y nombres tal como aparecen en los fragmentos.
5. Menciona entre corchetes el número del fragmento que respalda cada dato, por ejemplo [1] o [2].
6. No inventes documentos, páginas, cifras ni causas.`

export type PromptChunk = { documentName: string; page: number; content: string }

export function buildUserPrompt(question: string, chunks: PromptChunk[]): string {
  const fragments = chunks
    .map((c, i) => `[${i + 1}] (${c.documentName}, página ${c.page})\n${c.content}`)
    .join('\n\n')
  return `FRAGMENTOS:\n${fragments}\n\nPREGUNTA: ${question}`
}

/**
 * El modelo indicó que no hay información si su respuesta empieza con "No encontré información"
 * (sin distinguir acentos ni mayúsculas). En ese caso se muestra la frase fija y sin fuentes.
 */
export function isNoInfoAnswer(text: string): boolean {
  return normalize(text).startsWith('no encontre informacion')
}

/** Quita bloques <think>…</think> (y uno sin cerrar al inicio) y recorta espacios. */
export function cleanAnswer(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^\s*<think>[\s\S]*$/i, '')
    .trim()
}
