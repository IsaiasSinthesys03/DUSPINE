import { PageHeader } from "@/components/ui/page-header"
import { requirePagePermission } from "@/lib/auth/permissions"
import { getTeam } from "@/features/equipo/queries"
import { TeamManager } from "@/features/equipo/components/team-manager"

export const metadata = { title: "Equipo" }
export const dynamic = "force-dynamic"

export default async function EquipoPage() {
  const access = await requirePagePermission("equipo.gestionar")
  if (!access.ok) return access.element
  const { members, roles, projects } = await getTeam()
  const active = members.filter((m) => m.isActive).length

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Equipo" subtitle={`${active} activos · ${members.length - active} desactivados`} />
      <TeamManager members={members} roles={roles} projects={projects} currentUserId={access.ctx.userId} />
    </div>
  )
}
