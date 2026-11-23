import { PageHeader } from "@/components/ui/page-header"
import { requirePagePermission } from "@/lib/auth/permissions"

export const metadata = { title: "Documentos" }

// M3 (fase 5) agrega la lista y el procesamiento de documentos
export default async function DocumentosPage() {
  const access = await requirePagePermission("documentos.procesar")
  if (!access.ok) return access.element

  return <PageHeader title="Documentos" subtitle="Extracción de texto, fragmentos y embeddings" />
}
