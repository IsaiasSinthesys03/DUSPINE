import { PageHeader } from "@/components/ui/page-header"
import { requirePagePermission } from "@/lib/auth/permissions"
import { ProjectForm } from "@/features/obras/components/project-form"

export const metadata = { title: "Nueva obra" }

export default async function NuevaObraPage() {
  const access = await requirePagePermission("obras.editar")
  if (!access.ok) return access.element

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Nueva obra" subtitle="Los campos con * son obligatorios" />
      <ProjectForm mode="crear" />
    </div>
  )
}
