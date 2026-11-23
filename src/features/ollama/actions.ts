"use server"

import { fetchOllamaStatus, type OllamaStatus } from "@/lib/ollama"
import { getCurrentUserContext } from "@/lib/auth/permissions"

/** Estado de Ollama para la insignia del header (GET /api/tags con timeout de 1500 ms). */
export async function getOllamaStatus(): Promise<OllamaStatus> {
  if (!(await getCurrentUserContext())) return { state: "down" }
  return fetchOllamaStatus(1500)
}
