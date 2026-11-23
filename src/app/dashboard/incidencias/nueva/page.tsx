import { PageHeader } from "@/components/ui/page-header"
import { hasPermission, requirePagePermission } from "@/lib/auth/permissions"
import { registrableProjects } from "@/features/incidencias/queries"
import { IncidentForm } from "@/features/incidencias/components/incident-form"

export const metadata = { title: "Registrar incidencia" }
export const dynamic = "force-dynamic"

export default async function NuevaIncidenciaPage() {
  const access = await requirePagePermission("incidencias.registrar")
  if (!access.ok) return access.element
  const projects = await registrableProjects()

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Registrar incidencia" subtitle="Los campos con * son obligatorios" />
      <IncidentForm mode="crear" projects={projects} showCost={hasPermission(access.ctx, "incidencias.gestionar")} orgId={access.ctx.organizationId} />
    </div>
  )
}
