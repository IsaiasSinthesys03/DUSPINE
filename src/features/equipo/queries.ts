import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth/permissions'
import { dbErrorMessage } from '@/lib/network-errors'

export type TeamMember = {
  id: string
  fullName: string
  email: string
  roleId: string
  roleName: string
  isActive: boolean
  mustChangePassword: boolean
  projectIds: string[]
  projectCodes: string[]
}
export type RoleOption = { id: string; displayName: string; key: string; isSystem: boolean; capabilities: string[]; users: number }
export type ProjectOption = { id: string; code: string; name: string }

export async function getTeam(): Promise<{ members: TeamMember[]; roles: RoleOption[]; projects: ProjectOption[] }> {
  const ctx = await requirePermission('equipo.gestionar')
  const supabase = await createClient()
  const org = ctx.organizationId
  const [users, roles, members, projects] = await Promise.all([
    supabase.from('users').select('id, full_name, email, role_id, is_active, must_change_password').eq('organization_id', org).order('full_name'),
    supabase.from('roles').select('id, key, display_name, is_system, capabilities').eq('organization_id', org).order('display_name'),
    supabase.from('project_members').select('user_id, project_id').eq('organization_id', org),
    supabase.from('projects').select('id, code, name').eq('organization_id', org).eq('is_active', true).order('code'),
  ])
  for (const r of [users, roles, members, projects]) if (r.error) throw new Error(dbErrorMessage(r.error, 'No se pudo leer el equipo'))
  const code = new Map(projects.data!.map((p) => [p.id, p.code]))
  const roleById = new Map(roles.data!.map((r) => [r.id, r]))
  const byUser = new Map<string, string[]>()
  for (const m of members.data!) byUser.set(m.user_id, [...(byUser.get(m.user_id) ?? []), m.project_id])
  return {
    members: users.data!.map((u) => {
      const pids = (byUser.get(u.id) ?? []).filter((p) => code.has(p))
      return {
        id: u.id,
        fullName: u.full_name,
        email: u.email,
        roleId: u.role_id,
        roleName: roleById.get(u.role_id)?.display_name ?? '—',
        isActive: u.is_active,
        mustChangePassword: u.must_change_password,
        projectIds: pids,
        projectCodes: pids.map((p) => code.get(p)!).sort(),
      }
    }),
    roles: roles.data!.map((r) => ({
      id: r.id,
      displayName: r.display_name,
      key: r.key,
      isSystem: r.is_system,
      capabilities: r.capabilities,
      users: users.data!.filter((u) => u.role_id === r.id).length,
    })),
    projects: projects.data!,
  }
}
