import { notFound } from "next/navigation"
import { PageHeader } from "@/components/ui/page-header"
import { requirePagePermission } from "@/lib/auth/permissions"
import { getEditableProject } from "@/features/obras/queries"
import { ProjectForm } from "@/features/obras/components/project-form"
import { ProjectActiveButton } from "@/features/obras/components/project-active-button"

export const metadata = { title: "Editar obra" }
export const dynamic = "force-dynamic"

export default async function EditarObraPage({ params }: { params: Promise<{ id: string }> }) {
  const access = await requirePagePermission("obras.editar")
  if (!access.ok) return access.element

  const { id } = await params
  const p = await getEditableProject(id)
  if (!p) notFound()

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={`Editar obra ${p.code}`}
        subtitle={p.isActive ? "Activa" : "Inactiva: no aparece en el tablero, la carga de datos ni el asistente"}
        actions={<ProjectActiveButton projectId={p.id} code={p.code} isActive={p.isActive} />}
      />
      <ProjectForm
        mode="editar"
        projectId={p.id}
        defaults={{
          code: p.code,
          name: p.name,
          location: p.location,
          startDate: p.startDate,
          endDate: p.endDate,
          phase: p.phase,
          contingencyBudget: String(p.contingencyBudget),
        }}
      />
    </div>
  )
}
