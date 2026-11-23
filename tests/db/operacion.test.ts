// Pruebas de la base de operación (docs/04b_BASE_DE_DATOS_OPERACION.md §7).
// Usa solo datos temporales: obras TMPOPA y TMPOPB, un cabo temporal miembro solo de TMPOPB y
// un usuario de otra organización. Nunca toca las obras A, B y C ni los datos de la demo.
// Todo se borra en afterAll aunque alguna prueba falle.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import type { Database } from '../../src/types/supabase'

process.loadEnvFile('.env.local')
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const SECRET_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!
const PASSWORD = 'Duspine2026!'

const DEMO_ORG = '00000000-0000-0000-0000-000000000001'
const CABO_ROLE = '00000000-0000-0000-0000-0000000000a3'
const OTHER_ORG = '00000000-0000-0000-0000-00000000f002'
const OTHER_ROLE = '00000000-0000-0000-0000-00000000f0a2'
const CABO_TMP_EMAIL = 'cabo-temporal-op@duspine.test'
const OTHER_EMAIL = 'otra-org-op@duspine.test'
const CODES = ['TMPOPA', 'TMPOPB']

type Db = SupabaseClient<Database>
const opts = { auth: { autoRefreshToken: false, persistSession: false } }
const admin: Db = createClient<Database>(URL, SECRET_KEY, opts)

async function signIn(email: string): Promise<Db> {
  const client = createClient<Database>(URL, PUBLISHABLE_KEY, opts)
  const { error } = await client.auth.signInWithPassword({ email, password: PASSWORD })
  if (error) throw new Error(`No se pudo iniciar sesión como ${email}: ${error.message}`)
  return client
}

async function createAuthUser(email: string): Promise<string> {
  const res = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })
  if (res.error) throw res.error
  return res.data.user.id
}

let projA: string // el cabo temporal NO es miembro
let projB: string // el cabo temporal sí es miembro
let caboTmpId: string | null = null
let otherId: string | null = null
let residenteId: string
let residente: Db
let gerente: Db
let caboTmp: Db
let incA: string // incidencia de TMPOPA (creada por admin)

const incidentBase = (project: string, title: string) => ({
  project_id: project,
  occurred_on: '2026-11-20',
  category: 'SEGURIDAD',
  priority: 'NORMAL',
  status: 'OPEN',
  title,
  description: 'Fila creada por tests/db/operacion.test.ts',
})

const photoPath = (project: string, incident: string) => `${DEMO_ORG}/${project}/incidencias/${incident}/${randomUUID()}.jpg`

async function insertPhotoAsAdmin(incident: string, project: string, kind: 'problema' | 'solucion', by: string) {
  return admin.from('incident_photos').insert({
    organization_id: DEMO_ORG,
    incident_id: incident,
    kind,
    storage_path: photoPath(project, incident),
    mime_type: 'image/jpeg',
    size_bytes: 1000,
    uploaded_by: by,
  })
}

beforeAll(async () => {
  // Obras temporales con programa de 4 semanas
  const { data: projs, error } = await admin
    .from('projects')
    .upsert(
      CODES.map((code) => ({ organization_id: DEMO_ORG, code, name: `Obra temporal ${code}`, is_active: false })),
      { onConflict: 'organization_id,code' }
    )
    .select('id, code')
  if (error) throw error
  projA = projs.find((p) => p.code === 'TMPOPA')!.id
  projB = projs.find((p) => p.code === 'TMPOPB')!.id
  const weeks = [1, 2, 3, 4].map((w) => ({
    organization_id: DEMO_ORG,
    project_id: projA,
    week: w,
    week_start: `2026-08-${String(3 + (w - 1) * 7).padStart(2, '0')}`,
    planned_progress: w * 20,
    actual_progress: w <= 2 ? w * 18 : null,
    actual_source: 'csv',
  }))
  const { error: schErr } = await admin.from('project_schedule').insert(weeks)
  if (schErr) throw schErr

  // Incidencia de TMPOPA y una de TMPOPB con folio 7 (para comprobar el folio siguiente)
  const { data: a, error: aErr } = await admin
    .from('incidents')
    .insert({ ...incidentBase(projA, 'Incidencia temporal en A'), organization_id: DEMO_ORG, folio: 1 })
    .select('id')
    .single()
  if (aErr) throw aErr
  incA = a.id
  const { error: bErr } = await admin
    .from('incidents')
    .insert({ ...incidentBase(projB, 'Incidencia temporal folio 7'), organization_id: DEMO_ORG, folio: 7 })
  if (bErr) throw bErr
  await admin.from('incident_comments').insert({ organization_id: DEMO_ORG, incident_id: incA, author_id: (await admin.from('users').select('id').eq('email', 'gerente@duspine.test').single()).data!.id, body: 'Comentario en A' })

  // Cabo temporal: rol Cabo de la demo, miembro solo de TMPOPB
  caboTmpId = await createAuthUser(CABO_TMP_EMAIL)
  const { error: uErr } = await admin.from('users').insert({
    id: caboTmpId, organization_id: DEMO_ORG, role_id: CABO_ROLE, full_name: 'Cabo temporal', email: CABO_TMP_EMAIL,
  })
  if (uErr) throw uErr
  const { error: mErr } = await admin.from('project_members').insert({ organization_id: DEMO_ORG, project_id: projB, user_id: caboTmpId })
  if (mErr) throw mErr

  // Usuario de otra organización
  await admin.from('organizations').upsert({ id: OTHER_ORG, name: 'Organización de prueba operación' })
  await admin.from('roles').upsert({
    id: OTHER_ROLE, organization_id: OTHER_ORG, key: 'gerente', display_name: 'Gerente',
    capabilities: ['obras.ver', 'datos.cargar', 'incidencias.gestionar', 'incidencias.comentar'],
  })
  otherId = await createAuthUser(OTHER_EMAIL)
  const { error: oErr } = await admin.from('users').insert({
    id: otherId, organization_id: OTHER_ORG, role_id: OTHER_ROLE, full_name: 'Otra organización', email: OTHER_EMAIL,
  })
  if (oErr) throw oErr

  residenteId = (await admin.from('users').select('id').eq('email', 'residente@duspine.test').single()).data!.id
  ;[residente, gerente, caboTmp] = await Promise.all([
    signIn('residente@duspine.test'),
    signIn('gerente@duspine.test'),
    signIn(CABO_TMP_EMAIL),
  ])
})

afterAll(async () => {
  // Borrar las obras elimina en cascada programa, incidencias, historial, comentarios, fotos,
  // capturas, notificaciones de esas obras y el equipo por obra
  await admin.from('projects').delete().eq('organization_id', DEMO_ORG).in('code', CODES)
  if (caboTmpId) await admin.auth.admin.deleteUser(caboTmpId)
  if (otherId) await admin.auth.admin.deleteUser(otherId)
  await admin.from('organizations').delete().eq('id', OTHER_ORG)
})

/** Incidencia del panel registrada por el cabo temporal en TMPOPB. */
async function caboRegisters(title: string) {
  return caboTmp
    .from('incidents')
    .insert({ ...incidentBase(projB, title), source: 'panel', created_by: caboTmpId! })
    .select('id, folio')
    .single()
}

describe('Operación: RLS, triggers y RPC', () => {
  it('1. otra organización no ve comentarios, fotos, capturas, notificaciones ni equipo por obra', async () => {
    const other = await signIn(OTHER_EMAIL)
    for (const table of ['incident_comments', 'incident_photos', 'progress_captures', 'notifications', 'project_members', 'incident_events'] as const) {
      const { data, error } = await other.from(table).select('id').eq('organization_id', DEMO_ORG)
      expect(error, table).toBeNull()
      expect(data, table).toHaveLength(0)
    }
  })

  it('2. el cabo registra en una obra donde es miembro y recibe el folio siguiente', async () => {
    const { data, error } = await caboRegisters('Fuga en cimbra temporal')
    expect(error).toBeNull()
    expect(data!.folio).toBe(8)
  })

  it('3. el cabo no registra en una obra donde no es miembro', async () => {
    const { error } = await caboTmp
      .from('incidents')
      .insert({ ...incidentBase(projA, 'No debe insertarse'), source: 'panel', created_by: caboTmpId! })
    expect(error?.code).toBe('42501')
  })

  it('4. el cabo no puede insertar con source = csv', async () => {
    const { error } = await caboTmp
      .from('incidents')
      .insert({ ...incidentBase(projB, 'No debe insertarse csv'), source: 'csv', created_by: caboTmpId!, folio: 99 })
    expect(error?.code).toBe('42501')
  })

  it('5. el cabo no puede cambiar assigned_to', async () => {
    const { data } = await caboRegisters('Incidencia para asignar')
    const { error } = await caboTmp.from('incidents').update({ assigned_to: caboTmpId }).eq('id', data!.id)
    expect(error?.message).toContain('No tienes permiso para cambiar esos campos')
  })

  it('6 a 8. transiciones: OPEN→CLOSED no; IN_REVIEW sin foto no; rechazar sin motivo no', async () => {
    const { data } = await caboRegisters('Incidencia para transiciones')
    const id = data!.id

    const closed = await residente.from('incidents').update({ status: 'CLOSED' }).eq('id', id)
    expect(closed.error?.message).toContain('Transición no permitida')

    const noPhoto = await residente.from('incidents').update({ status: 'IN_REVIEW' }).eq('id', id)
    expect(noPhoto.error?.message).toContain('foto de la solución')

    const photo = await insertPhotoAsAdmin(id, projB, 'solucion', residenteId)
    expect(photo.error).toBeNull()
    const review = await residente.from('incidents').update({ status: 'IN_REVIEW' }).eq('id', id)
    expect(review.error).toBeNull()

    const noReason = await residente.from('incidents').update({ status: 'REJECTED' }).eq('id', id)
    expect(noReason.error?.message).toContain('motivo')
    const withReason = await residente
      .from('incidents')
      .update({ status: 'REJECTED', status_reason: 'Prueba de base de datos' })
      .eq('id', id)
    expect(withReason.error).toBeNull()

    const { data: events } = await admin.from('incident_events').select('event_type, note').eq('incident_id', id).order('created_at')
    expect(events!.map((e) => e.event_type)).toEqual(['creada', 'foto', 'estado', 'estado'])
    expect(events!.at(-1)!.note).toBe('Prueba de base de datos')
  })

  it('9. la sexta foto de problema se rechaza', async () => {
    const { data } = await caboRegisters('Incidencia con muchas fotos')
    for (let i = 0; i < 5; i++) expect((await insertPhotoAsAdmin(data!.id, projB, 'problema', caboTmpId!)).error).toBeNull()
    const sixth = await insertPhotoAsAdmin(data!.id, projB, 'problema', caboTmpId!)
    expect(sixth.error?.message).toContain('Máximo 5')
  })

  const capturePhotos = (capture: string, week: number, n: number) =>
    Array.from({ length: n }, () => ({
      path: `${DEMO_ORG}/${projA}/avance/${week}/${capture}/${randomUUID()}.jpg`,
      mime: 'image/jpeg', size: 2000, width: 1600, height: 1200,
    }))

  it('10. capture_progress con 0 o 6 fotos falla', async () => {
    for (const n of [0, 6]) {
      const id = randomUUID()
      const { error } = await residente.rpc('capture_progress', {
        p_capture: id, p_project: projA, p_week: 3, p_actual: 50, p_note: '', p_photos: capturePhotos(id, 3, n),
      })
      expect(error?.message, `${n} fotos`).toContain('Agrega de 1 a 5 fotos')
    }
  })

  it('11. capture_progress en una semana que no está en el programa falla sin crear filas', async () => {
    const id = randomUUID()
    const { error } = await residente.rpc('capture_progress', {
      p_capture: id, p_project: projA, p_week: 9, p_actual: 50, p_note: '', p_photos: capturePhotos(id, 9, 1),
    })
    expect(error?.message).toContain('no está en el programa')
    const { data } = await admin.from('progress_captures').select('id').eq('id', id)
    expect(data).toHaveLength(0)
  })

  it('12. capture_progress válido actualiza el avance real con origen panel', async () => {
    const id = randomUUID()
    const { data, error } = await residente.rpc('capture_progress', {
      p_capture: id, p_project: projA, p_week: 3, p_actual: 52.5, p_note: 'Captura de prueba', p_photos: capturePhotos(id, 3, 2),
    })
    expect(error).toBeNull()
    expect(data).toBe(id)
    const { data: row } = await admin
      .from('project_schedule').select('actual_progress, actual_source, captured_by').eq('project_id', projA).eq('week', 3).single()
    expect(Number(row!.actual_progress)).toBe(52.5)
    expect(row!.actual_source).toBe('panel')
    expect(row!.captured_by).toBe(residenteId)
    const { data: photos } = await admin.from('progress_photos').select('id').eq('capture_id', id)
    expect(photos).toHaveLength(2)
    const { data: cap } = await admin.from('progress_captures').select('previous_progress').eq('id', id).single()
    expect(cap!.previous_progress).toBeNull()
  })

  it('13. un update que cambia avance real y planeado con origen panel se rechaza', async () => {
    const { error } = await residente
      .from('project_schedule')
      .update({ actual_progress: 50, planned_progress: 1, actual_source: 'panel' })
      .eq('project_id', projA)
      .eq('week', 2)
    expect(error?.message).toContain('solo cambia el avance real')
  })

  it('14. recargar el CSV conserva el avance capturado y actualiza el planeado', async () => {
    const { error } = await residente.from('project_schedule').upsert(
      { project_id: projA, week: 3, week_start: '2026-08-17', planned_progress: 66, actual_progress: 10, actual_source: 'csv' },
      { onConflict: 'project_id,week' }
    )
    expect(error).toBeNull()
    const { data } = await admin
      .from('project_schedule').select('actual_progress, planned_progress, actual_source').eq('project_id', projA).eq('week', 3).single()
    expect(Number(data!.actual_progress)).toBe(52.5)
    expect(Number(data!.planned_progress)).toBe(66)
    expect(data!.actual_source).toBe('panel')
  })

  it('15. cada usuario solo ve sus notificaciones', async () => {
    const { data } = await caboRegisters('Incidencia para notificar')
    const { error } = await residente.from('incidents').update({ assigned_to: caboTmpId }).eq('id', data!.id)
    expect(error).toBeNull()
    const { data: own } = await caboTmp.from('notifications').select('type, title').eq('incident_id', data!.id)
    expect(own).toEqual([expect.objectContaining({ type: 'asignada' })])
    const { data: others } = await residente.from('notifications').select('id').eq('user_id', caboTmpId!)
    expect(others).toHaveLength(0)
  })

  it('16. el rol Gerente no puede perder roles.gestionar', async () => {
    const { data: role } = await admin.from('roles').select('id, capabilities').eq('organization_id', DEMO_ORG).eq('key', 'gerente').single()
    const { error } = await gerente
      .from('roles')
      .update({ capabilities: role!.capabilities.filter((c) => c !== 'roles.gestionar') })
      .eq('id', role!.id)
    expect(error?.message).toContain('debe conservar')
    const { data: after } = await admin.from('roles').select('capabilities').eq('id', role!.id).single()
    expect(after!.capabilities).toContain('roles.gestionar')
  })

  it('17. dos registros simultáneos en la misma obra reciben folios distintos', async () => {
    const [r1, r2] = await Promise.all([caboRegisters('Simultánea uno'), caboRegisters('Simultánea dos')])
    expect(r1.error).toBeNull()
    expect(r2.error).toBeNull()
    expect(r1.data!.folio).not.toBe(r2.data!.folio)
  })

  it('18. el cabo miembro solo de TMPOPB ve únicamente incidencias de TMPOPB', async () => {
    const { data } = await caboTmp.from('incidents').select('project_id').in('project_id', [projA, projB])
    expect(data!.length).toBeGreaterThan(0)
    expect(new Set(data!.map((r) => r.project_id))).toEqual(new Set([projB]))
  })

  it('19. ese cabo no ve historial, comentarios ni fotos de una incidencia de TMPOPA', async () => {
    expect((await insertPhotoAsAdmin(incA, projA, 'problema', residenteId)).error).toBeNull()
    for (const table of ['incident_comments', 'incident_events', 'incident_photos'] as const) {
      const { data: control } = await admin.from(table).select('id').eq('incident_id', incA)
      expect(control!.length, `${table} (control)`).toBeGreaterThan(0)
      const { data } = await caboTmp.from(table).select('id').eq('incident_id', incA)
      expect(data, table).toHaveLength(0)
    }
  })

  it('20. ese cabo no puede comentar en una incidencia de TMPOPA', async () => {
    const { error } = await caboTmp.from('incident_comments').insert({ incident_id: incA, body: 'No debe insertarse' })
    expect(error?.code).toBe('42501')
  })

  it('22. el cabo no puede hacer lo que solo hace el backend de confianza', async () => {
    const { data: own } = await caboRegisters('Incidencia para backend')
    const id = own!.id

    // a) is_trusted_backend y notify_incident no se pueden llamar por RPC
    const trusted = await caboTmp.rpc('is_trusted_backend' as never)
    expect(trusted.error?.code, 'is_trusted_backend').toBe('42501')
    const notify = await caboTmp.rpc('notify_incident' as never, {
      p_incident: incA, p_type: 'estado', p_title: 'Falsa', p_body: 'Falsa', p_only: residenteId,
    } as never)
    expect(notify.error?.code, 'notify_incident').toBe('42501')
    const { data: fake } = await admin.from('notifications').select('id').eq('title', 'Falsa')
    expect(fake).toHaveLength(0)

    // b) insertar notificaciones directamente (solo las crean los triggers)
    const ins = await caboTmp.from('notifications').insert({
      organization_id: DEMO_ORG, user_id: residenteId, type: 'estado', title: 'Falsa directa',
    })
    expect(ins.error?.code).toBe('42501')

    // c) set_config no está expuesto: no se puede fingir el claim de service_role
    const setCfg = await caboTmp.rpc('set_config' as never, {
      setting_name: 'request.jwt.claims', new_value: '{"role":"service_role"}', is_local: true,
    } as never)
    expect(setCfg.error).not.toBeNull()

    // d) encabezados con un rol falso no cambian el rol: la guardia sigue bloqueando
    const forged = createClient<Database>(URL, PUBLISHABLE_KEY, {
      ...opts,
      global: { headers: { 'request.jwt.claims': '{"role":"service_role"}', 'x-role': 'service_role', role: 'service_role' } },
    })
    await forged.auth.signInWithPassword({ email: CABO_TMP_EMAIL, password: PASSWORD })
    const assign = await forged.from('incidents').update({ assigned_to: caboTmpId }).eq('id', id)
    expect(assign.error?.message).toContain('No tienes permiso para cambiar esos campos')

    // e) anon tampoco puede llamar is_trusted_backend
    const anon = createClient<Database>(URL, PUBLISHABLE_KEY, opts)
    expect((await anon.rpc('is_trusted_backend' as never)).error?.code).toBe('42501')

    // Control: el backend (service_role) sí puede asignar
    const ok = await admin.from('incidents').update({ assigned_to: caboTmpId }).eq('id', id)
    expect(ok.error).toBeNull()
  })

  it('21. el residente (gestiona) ve las incidencias de las dos obras', async () => {
    const { data } = await residente.from('incidents').select('project_id').in('project_id', [projA, projB])
    expect(new Set(data!.map((r) => r.project_id))).toEqual(new Set([projA, projB]))
  })
})
