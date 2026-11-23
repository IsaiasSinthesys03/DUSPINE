import { PageHeader } from "@/components/ui/page-header"
import { requirePagePermission } from "@/lib/auth/permissions"
import { embedModel, fetchOllamaStatus, ollamaHost } from "@/lib/ollama"
import { listDocuments } from "@/features/documentos/actions"
import { DocumentsTable } from "@/features/documentos/components/documents-table"

export const metadata = { title: "Documentos" }

export default async function DocumentosPage() {
  const access = await requirePagePermission("documentos.procesar")
  if (!access.ok) return access.element

  const [documents, ollama] = await Promise.all([listDocuments(), fetchOllamaStatus(1500)])

  // Para procesar solo hace falta el modelo de embeddings
  const model = embedModel()
  const ollamaMessage =
    ollama.state === "down"
      ? `No se pudo conectar con Ollama en ${ollamaHost()}. Ejecuta "ollama serve".`
      : ollama.state === "missing" && ollama.missing.includes(model)
        ? `Falta el modelo ${model}. Ejecuta "ollama pull ${model}".`
        : ""

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Documentos" subtitle="Extracción de texto, fragmentos y embeddings con Ollama local" />
      <DocumentsTable documents={documents} ollamaReady={!ollamaMessage} ollamaMessage={ollamaMessage} />
    </div>
  )
}
