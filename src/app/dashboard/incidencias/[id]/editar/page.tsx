import Link from "next/link"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/ui/page-header"
import { requirePagePermission } from "@/lib/auth/permissions"
import { canManage, getIncident } from "@/features/incidencias/queries"
import { IncidentForm } from "@/features/incidencias/components/incident-form"

export const metadata = { title: "Editar incidencia" }
export const dynamic = "force-dynamic"

export default async function EditarIncidenciaPage({ params }: { params: Promise<{ id: string }> }) {
  const access = await requirePagePermission("obras.ver")
  if (!access.ok) return access.element
  const { id } = await params
  const i = await getIncident(id)
  const allowed = i && (canManage(access.ctx) || (i.createdBy?.id === access.ctx.userId && i.status === "OPEN"))
  if (!i || !allowed) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center">
        <p className="text-sm text-muted-foreground">
          {i ? "Solo quien la registró puede editarla mientras esté abierta." : "No encontramos esa incidencia o no tienes acceso a ella."}
        </p>
        <Button asChild variant="outline">
          <Link href={i ? `/dashboard/incidencias/${i.id}` : "/dashboard/incidencias"}>Volver</Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={`Editar incidencia ${i.label}`} subtitle={`Obra ${i.projectCode} · ${i.projectName}`} />
      <IncidentForm
        mode="editar"
        incidentId={i.id}
        projects={[]}
        showCost={false}
        defaults={{
          category: i.category,
          priority: i.priority,
          title: i.title,
          description: i.description,
          occurredOn: i.occurredOn,
          locationNote: i.locationNote ?? "",
        }}
      />
    </div>
  )
}
