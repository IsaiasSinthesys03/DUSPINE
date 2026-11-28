// Roles personalizados y administración (docs/modulos/M11_USUARIOS_ROLES_CONFIG.md §6), contra la base.
// Datos temporales: rol "supervisor_tmp", usuario supervisor-temporal@duspine.test y obra TMPROLA.
// Todo se borra en afterAll.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../src/types/supabase'

process.loadEnvFile('.env.local')
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const admin = createClient<Database>(URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } })
const PASSWORD = 'Duspine2026!'
const ORG = '00000000-0000-0000-0000-000000000001'
const GERENTE_ROLE = '00000000-0000-0000-0000-0000000000a1'
const EMAIL = 'supervisor-temporal@duspine.test'

type Db = SupabaseClient<Database>
async function signIn(email: string): Promise<Db> {
  const c = createClient<Database>(URL, KEY, { auth: { autoRefreshToken: false, persistSession: false } })
  const { error } = await c.auth.signInWithPassword({ email, password: PASSWORD })
  if (error) throw error
  return c
}

let roleId = ''
let userId: string | null = null
let projectId = ''
let incidentId = ''
let logId = ''
let sup: Db
let gerente: Db
let residente: Db
let gerenteId = ''
let cabo: Db

beforeAll(async () => {
  const { data: role, error } = await admin
    .from('roles')
    .insert({ organization_id: ORG, key: 'supervisor_tmp', display_name: 'Supervisor temporal', is_system: false, capabilities: ['obras.ver', 'incidencias.gestionar', 'incidencias.comentar'] })
    .select('id')
    .single()
  if (error) throw error
  roleId = role.id
  const u = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true })
  if (u.error) throw u.error
  userId = u.data.user.id
  const { error: pErr } = await admin.from('users').insert({ id: userId, organization_id: ORG, role_id: roleId, full_name: 'Supervisor temporal', email: EMAIL })
  if (pErr) throw pErr
  const { data: p } = await admin.from('projects').insert({ organization_id: ORG, code: 'TMPROLA', name: 'Obra temporal roles', is_active: false }).select('id').single()
  projectId = p!.id
  const { data: inc } = await admin
    .from('incidents')
    .insert({ organization_id: ORG, project_id: projectId, folio: 1, occurred_on: '2026-11-20', category: 'CALIDAD', priority: 'NORMAL', status: 'OPEN', title: 'Incidencia temporal roles', description: 'Temporal', source: 'panel', estimated_cost: 1000 })
    .select('id')
    .single()
  incidentId = inc!.id
  const { data: log } = await admin.from('ai_usage_logs').insert({ organization_id: ORG, task_type: 'risk_rule', model: 'regla', latency_ms: 1, success: true, metadata: { prueba: 'roles.test' } }).select('id').single()
  logId = log!.id
  gerenteId = (await admin.from('users').select('id').eq('email', 'gerente@duspine.test').single()).data!.id
  // El cabo es miembro de TMPROLA para que vea la incidencia (y aun así no sus costos)
  const caboId = (await admin.from('users').select('id').eq('email', 'cabo@duspine.test').single()).data!.id
  await admin.from('project_members').insert({ organization_id: ORG, project_id: projectId, user_id: caboId })
  ;[sup, gerente, residente, cabo] = await Promise.all([signIn(EMAIL), signIn('gerente@duspine.test'), signIn('residente@duspine.test'), signIn('cabo@duspine.test')])
})

afterAll(async () => {
  if (logId) await admin.from('ai_usage_logs').delete().eq('id', logId)
  if (projectId) await admin.from('projects').delete().eq('id', projectId)
  if (userId) await admin.auth.admin.deleteUser(userId) // borra public.users en cascada
  if (roleId) await admin.from('roles').delete().eq('id', roleId)
})

describe('Rol personalizado "Supervisor" (incidencias.gestionar, sin costos ni métricas)', () => {
  it('ve incidencias de una obra donde no es miembro (gestiona)', async () => {
    const { data } = await sup.from('incidents').select('id').eq('id', incidentId)
    expect(data).toHaveLength(1)
  })

  it('puede asignar y rechazar con motivo', async () => {
    expect((await sup.from('incidents').update({ assigned_to: gerenteId }).eq('id', incidentId)).error).toBeNull()
    expect((await sup.from('incidents').update({ status: 'REJECTED', status_reason: 'Prueba de roles' }).eq('id', incidentId)).error).toBeNull()
  })

  it('no puede cambiar costos (la base lo rechaza)', async () => {
    const { error } = await sup.from('incidents').update({ estimated_cost: 5 }).eq('id', incidentId)
    expect(error?.message).toContain('No tienes permiso para cambiar los costos')
    const { data } = await admin.from('incidents').select('estimated_cost').eq('id', incidentId).single()
    expect(Number(data!.estimated_cost)).toBe(1000)
  })

  it('no ve métricas (ai_usage_logs)', async () => {
    const { data } = await sup.from('ai_usage_logs').select('id').eq('id', logId)
    expect(data).toHaveLength(0)
  })

  it('no puede cargar incidencias por CSV ni editar roles', async () => {
    const ins = await sup.from('incidents').insert({ project_id: projectId, folio: 2, occurred_on: '2026-11-21', category: 'CALIDAD', priority: 'NORMAL', status: 'OPEN', title: 'No debe', description: 'x', source: 'csv' })
    expect(ins.error?.code).toBe('42501')
    const { data } = await sup.from('roles').update({ display_name: 'Hackeado' }).eq('id', roleId).select('id')
    expect(data).toHaveLength(0)
  })

  it('el residente (sin equipo.gestionar) no puede cambiar el rol de otro usuario', async () => {
    const { data } = await residente.from('users').update({ role_id: GERENTE_ROLE }).eq('id', userId!).select('id')
    expect(data ?? []).toHaveLength(0)
    const { data: after } = await admin.from('users').select('role_id').eq('id', userId!).single()
    expect(after!.role_id).toBe(roleId)
  })
})

describe('Protecciones de administración', () => {
  it('el Gerente no puede quitarse roles.gestionar ni equipo.gestionar', async () => {
    const { data: role } = await admin.from('roles').select('capabilities').eq('id', GERENTE_ROLE).single()
    for (const cap of ['roles.gestionar', 'equipo.gestionar']) {
      const { error } = await gerente.from('roles').update({ capabilities: role!.capabilities.filter((c) => c !== cap) }).eq('id', GERENTE_ROLE)
      expect(error?.message, cap).toContain('debe conservar')
    }
  })

  it('nadie puede desactivarse a sí mismo', async () => {
    const { error } = await gerente.from('users').update({ is_active: false }).eq('id', gerenteId)
    expect(error?.message).toContain('No puedes desactivar tu propia cuenta')
  })

  it('un rol en uso no se borra', async () => {
    const { data } = await gerente.from('roles').delete().eq('id', roleId).select('id')
    expect(data ?? []).toHaveLength(0)
    expect((await admin.from('roles').select('id').eq('id', roleId)).data).toHaveLength(1)
  })

  it('un rol del sistema no cambia de clave', async () => {
    const { error } = await gerente.from('roles').update({ key: 'jefe' }).eq('id', GERENTE_ROLE)
    expect(error?.message).toContain('no cambian de clave')
  })
})

describe('Lectura de costos bloqueada en la base (privilegios por columna + incident_costs)', () => {
  it('el cabo y el Supervisor ven la incidencia pero no sus costos (select directo ni función)', async () => {
    for (const [who, client] of [['cabo', cabo], ['supervisor', sup]] as const) {
      const visible = await client.from('incidents').select('id, title').eq('id', incidentId)
      expect(visible.data, who).toHaveLength(1)
      for (const col of ['estimated_cost', 'actual_cost'] as const) {
        const direct = await client.from('incidents').select(col).eq('id', incidentId)
        expect(direct.error?.message, `${who} ${col}`).toMatch(/permission denied/i)
        expect(direct.data ?? null).toBeNull()
      }
      const fn = await client.rpc('incident_costs', { p_incident_ids: [incidentId] })
      expect(fn.error?.message, `${who} función`).toContain('No tienes permiso para ver costos')
      expect(fn.data ?? null).toBeNull()
    }
  })

  it('el residente y el gerente leen los costos con la función; el select directo también les falla', async () => {
    for (const [who, client] of [['residente', residente], ['gerente', gerente]] as const) {
      const fn = await client.rpc('incident_costs', { p_incident_ids: [incidentId] })
      expect(fn.error, who).toBeNull()
      expect(fn.data!.map((c) => [c.incident_id, Number(c.estimated_cost)]), who).toEqual([[incidentId, 1000]])
      const direct = await client.from('incidents').select('estimated_cost').eq('id', incidentId)
      expect(direct.error?.message, who).toMatch(/permission denied/i)
    }
  })

  it('la función no devuelve costos de otra organización ni la puede llamar anon', async () => {
    const anon = createClient<Database>(URL, KEY, { auth: { autoRefreshToken: false, persistSession: false } })
    const a = await anon.rpc('incident_costs', {})
    expect(a.error?.code).toBe('42501')
    const all = await gerente.rpc('incident_costs', {})
    expect(all.error).toBeNull()
    const { data: orgs } = await admin.from('incidents').select('id, organization_id').in('id', all.data!.map((c) => c.incident_id))
    expect(new Set(orgs!.map((o) => o.organization_id))).toEqual(new Set([ORG]))
  })
})
describe('Carga de incidencias por CSV con costos protegidos (import_incidents_csv)', () => {
  const row = (title: string, cost = 10) => ({
    project_id: projectId, folio: 50, occurred_on: '2026-11-22', category: 'MATERIAL', priority: 'NORMAL',
    status: 'OPEN', title, description: 'Fila de prueba', estimated_cost: cost,
  })

  it('el cabo no la puede usar', async () => {
    const r = await cabo.rpc('import_incidents_csv', { p_rows: [row('CSV prueba cabo')] })
    expect(r.error?.message).toContain('No tienes permiso para cargar datos')
  })

  it('el residente inserta y actualiza (upsert) sin duplicar; el costo queda guardado', async () => {
    expect((await residente.rpc('import_incidents_csv', { p_rows: [row('CSV prueba residente', 10)] })).error).toBeNull()
    expect((await residente.rpc('import_incidents_csv', { p_rows: [row('CSV prueba residente', 25)] })).error).toBeNull()
    const { data } = await admin.from('incidents').select('estimated_cost, source, folio').eq('project_id', projectId).eq('title', 'CSV prueba residente')
    expect(data).toHaveLength(1)
    expect([Number(data![0].estimated_cost), data![0].source]).toEqual([25, 'csv'])
  })

  it('no toca una incidencia registrada en el panel con la misma obra, fecha y título', async () => {
    const r = await residente.rpc('import_incidents_csv', { p_rows: [{ ...row('Incidencia temporal roles', 1), occurred_on: '2026-11-20' }] })
    expect(r.error).toBeNull()
    const { data } = await admin.from('incidents').select('source, estimated_cost').eq('id', incidentId).single()
    expect([data!.source, Number(data!.estimated_cost)]).toEqual(['panel', 1000])
  })

  it('no acepta obras de otra organización', async () => {
    const r = await residente.rpc('import_incidents_csv', { p_rows: [{ ...row('Otra org'), project_id: '00000000-0000-0000-0000-00000000dead' }] })
    expect(r.error?.message).toContain('no pertenece a la organización')
  })
})
