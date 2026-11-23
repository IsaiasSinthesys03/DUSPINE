import { PageHeader } from "@/components/ui/page-header"
import { requirePagePermission } from "@/lib/auth/permissions"

export const metadata = { title: "Métricas" }

// M6 (fase 8) agrega tiempos, bitácora de uso y costo
export default async function MetricasPage() {
  const access = await requirePagePermission("metricas.ver")
  if (!access.ok) return access.element

  return <PageHeader title="Métricas" subtitle="Tiempos medidos y bitácora de uso" />
}
