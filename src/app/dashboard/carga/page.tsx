import { PageHeader } from "@/components/ui/page-header"
import { requirePagePermission } from "@/lib/auth/permissions"

export const metadata = { title: "Carga de datos" }

// M2 (fase 4) agrega la carga de CSV y documentos
export default async function CargaPage() {
  const access = await requirePagePermission("datos.cargar")
  if (!access.ok) return access.element

  return <PageHeader title="Carga de datos" subtitle="Programa de obra, incidencias y documentos" />
}
