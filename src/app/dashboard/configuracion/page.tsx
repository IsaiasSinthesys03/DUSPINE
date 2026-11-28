import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/ui/page-header"
import { getCurrentUserContext, hasPermission, requirePagePermission } from "@/lib/auth/permissions"
import { getTeam } from "@/features/equipo/queries"
import { createClient } from "@/lib/supabase/server"
import { RolesManager } from "@/features/roles/components/roles-manager"
import { OrganizationForm } from "@/features/configuracion/components/forms"
import type { RoleOption } from "@/features/equipo/queries"

export const metadata = { title: "Configuración" }
export const dynamic = "force-dynamic"

export default async function ConfiguracionPage() {
  // Se entra con roles.gestionar o con config.editar
  const ctx = await getCurrentUserContext()
  const canRoles = hasPermission(ctx, "roles.gestionar")
  const access = await requirePagePermission(canRoles ? "roles.gestionar" : "config.editar")
  if (!access.ok) return access.element
  const canOrg = hasPermission(access.ctx, "config.editar")

  let roles: RoleOption[] = []
  if (canRoles) {
    if (hasPermission(access.ctx, "equipo.gestionar")) roles = (await getTeam()).roles
    else {
      const supabase = await createClient()
      const [r, u] = await Promise.all([
        supabase.from("roles").select("id, key, display_name, is_system, capabilities").eq("organization_id", access.ctx.organizationId).order("display_name"),
        supabase.from("users").select("role_id").eq("organization_id", access.ctx.organizationId),
      ])
      roles = (r.data ?? []).map((x) => ({
        id: x.id,
        key: x.key,
        displayName: x.display_name,
        isSystem: x.is_system,
        capabilities: x.capabilities,
        users: (u.data ?? []).filter((y) => y.role_id === x.id).length,
      }))
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Configuración" subtitle="Roles y datos de la organización" />
      {canOrg && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Organización</CardTitle>
          </CardHeader>
          <CardContent>
            <OrganizationForm name={access.ctx.organizationName} />
          </CardContent>
        </Card>
      )}
      {canRoles && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Roles y permisos</CardTitle>
          </CardHeader>
          <CardContent>
            <RolesManager roles={roles} />
          </CardContent>
        </Card>
      )}
    </div>
  )
}
