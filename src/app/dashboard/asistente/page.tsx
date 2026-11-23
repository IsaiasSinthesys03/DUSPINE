import { PageHeader } from "@/components/ui/page-header"
import { requirePagePermission } from "@/lib/auth/permissions"

export const metadata = { title: "Asistente IA" }

// M5 (fase 7) agrega el chat con citas
export default async function AsistentePage() {
  const access = await requirePagePermission("asistente.usar")
  if (!access.ok) return access.element

  return <PageHeader title="Asistente IA" subtitle="Preguntas sobre los documentos de obra, con documento y página" />
}
