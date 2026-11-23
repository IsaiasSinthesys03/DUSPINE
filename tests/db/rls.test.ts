// Pruebas de RLS y permisos contra la base en la nube (docs/04_BASE_DE_DATOS.md §5).
// Todo lo que se crea aquí se borra en afterAll, aunque alguna prueba falle.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../src/types/supabase'

process.loadEnvFile('.env.local')
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const SECRET_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!
const PASSWORD = 'Duspine2026!'

const DEMO_ORG = '00000000-0000-0000-0000-000000000001'
const TEST_ORG = '00000000-0000-0000-0000-00000000f001'
const TEST_ROLE = '00000000-0000-0000-0000-00000000f0a1'
const TEST_EMAIL = 'prueba-rls@duspine.test'
const TEST_TITLE = 'Prueba RLS temporal'
const TEST_DOC = 'prueba_rls_vectores.txt'
// Obra temporal: las pruebas nunca tocan las obras A, B y C ni los datos de la demo
// (sin guion: la clave de obra debe cumplir ^[A-Z0-9]{1,8}$ desde la Fase 10)
const TEST_PROJECT_CODE = 'TMPRLS'

type Db = SupabaseClient<Database>
const opts = { auth: { autoRefreshToken: false, persistSession: false } }
const admin: Db = createClient<Database>(URL, SECRET_KEY, opts)

async function signIn(email: string): Promise<Db> {
  const client = createClient<Database>(URL, PUBLISHABLE_KEY, opts)
  const { error } = await client.auth.signInWithPassword({ email, password: PASSWORD })
  if (error) throw new Error(`No se pudo iniciar sesión como ${email}: ${error.message}`)
  return client
}

// Vector de 1024 dimensiones con 1 en la posición indicada
function unitVector(i: number): string {
  const v = new Array(1024).fill(0)
  v[i] = 1
  return `[${v.join(',')}]`
}

let testUserId: string | null = null
let projectA: string // obra temporal de la organización demo (no es la obra A real)
let demoIncidentId: string | null = null

beforeAll(async () => {
  const { data: proj, error } = await admin
    .from('projects')
    .upsert(
      { organization_id: DEMO_ORG, code: TEST_PROJECT_CODE, name: 'Obra temporal de pruebas RLS', is_active: false },
      { onConflict: 'organization_id,code' }
    )
    .select('id')
    .single()
  if (error) throw error
  projectA = proj.id

  // Una incidencia en la organización demo, para comprobar que la otra organización no la ve
  const { data: inc, error: incErr } = await admin
    .from('incidents')
    .insert({
      organization_id: DEMO_ORG,
      project_id: projectA,
      folio: 9999,
      occurred_on: '2026-08-04',
      category: 'MATERIAL',
      priority: 'NORMAL',
      status: 'OPEN',
      title: TEST_TITLE,
      description: 'Fila creada por tests/db/rls.test.ts',
    })
    .select('id')
    .single()
  if (incErr) throw incErr
  demoIncidentId = inc.id
})

afterAll(async () => {
  if (demoIncidentId) await admin.from('incidents').delete().eq('id', demoIncidentId)
  await admin.from('incidents').delete().eq('organization_id', DEMO_ORG).eq('title', TEST_TITLE)
  await admin.from('documents').delete().eq('organization_id', DEMO_ORG).eq('file_name', TEST_DOC)
  // Borrar la obra temporal elimina en cascada su programa, incidencias y fragmentos
  await admin.from('projects').delete().eq('organization_id', DEMO_ORG).eq('code', TEST_PROJECT_CODE)
  if (testUserId) await admin.auth.admin.deleteUser(testUserId) // borra public.users en cascada
  await admin.from('organizations').delete().eq('id', TEST_ORG) // borra el rol en cascada
})

describe('RLS y permisos', () => {
  it('un usuario de otra organización no ve las incidencias de la organización demo', async () => {
    await admin.from('organizations').upsert({ id: TEST_ORG, name: 'Organización de prueba RLS' })
    await admin.from('roles').upsert({
      id: TEST_ROLE,
      organization_id: TEST_ORG,
      key: 'gerente',
      display_name: 'Gerente',
      capabilities: ['obras.ver', 'datos.cargar'],
    })
    const { data, error } = await admin.auth.admin.createUser({
      email: TEST_EMAIL,
      password: PASSWORD,
      email_confirm: true,
    })
    if (error) throw error
    testUserId = data.user.id
    const { error: profErr } = await admin.from('users').insert({
      id: testUserId,
      organization_id: TEST_ORG,
      role_id: TEST_ROLE,
      full_name: 'Usuario de prueba RLS',
      email: TEST_EMAIL,
    })
    if (profErr) throw profErr

    const other = await signIn(TEST_EMAIL)
    const { data: rows, error: selErr } = await other
      .from('incidents')
      .select('id')
      .eq('organization_id', DEMO_ORG)
    expect(selErr).toBeNull()
    expect(rows).toHaveLength(0)

    // Control: el gerente demo sí la ve
    const gerente = await signIn('gerente@duspine.test')
    const { data: own } = await gerente.from('incidents').select('id').eq('id', demoIncidentId!)
    expect(own).toHaveLength(1)
  })

  it('el cabo no puede insertar incidencias (error de RLS)', async () => {
    const cabo = await signIn('cabo@duspine.test')
    const { error } = await cabo.from('incidents').insert({
      project_id: projectA,
      folio: 9998,
      occurred_on: '2026-08-05',
      category: 'MATERIAL',
      priority: 'NORMAL',
      status: 'OPEN',
      title: TEST_TITLE,
      description: 'No debe insertarse',
    })
    expect(error).not.toBeNull()
    expect(error!.code).toBe('42501') // insufficient_privilege: violación de política RLS
  })

  it('match_document_chunks ordena por similitud', async () => {
    const { data: doc, error } = await admin
      .from('documents')
      .insert({
        organization_id: DEMO_ORG,
        project_id: projectA,
        file_name: TEST_DOC,
        storage_path: `${DEMO_ORG}/${TEST_PROJECT_CODE}/${TEST_DOC}`,
        mime_type: 'text/plain',
        size_bytes: 10,
        status: 'listo',
      })
      .select('id')
      .single()
    if (error) throw error

    // Fragmentos en los ejes 0, 1 y 2; la consulta se acerca más al eje 1, luego al 0
    const { error: chErr } = await admin.from('document_chunks').insert(
      [0, 1, 2].map((i) => ({
        organization_id: DEMO_ORG,
        document_id: doc.id,
        project_id: projectA,
        chunk_index: i,
        page_number: 1,
        content: `fragmento ${i}`,
        embedding: unitVector(i),
      }))
    )
    if (chErr) throw chErr

    const q = new Array(1024).fill(0)
    q[0] = 0.5
    q[1] = 0.8
    q[2] = 0.1
    const gerente = await signIn('gerente@duspine.test')
    const { data, error: rpcErr } = await gerente.rpc('match_document_chunks', {
      query_embedding: `[${q.join(',')}]`,
      match_count: 3,
      filter_project_id: projectA,
    })
    expect(rpcErr).toBeNull()
    expect(data!.map((r) => r.content)).toEqual(['fragmento 1', 'fragmento 0', 'fragmento 2'])
    expect(data![0].similarity).toBeGreaterThan(data![1].similarity)

    // La envolvente medida devuelve el mismo orden y el tiempo dentro de PostgreSQL
    const { data: timed, error: timedErr } = await gerente.rpc('match_document_chunks_timed', {
      query_embedding: `[${q.join(',')}]`,
      match_count: 3,
      filter_project_id: projectA,
    })
    expect(timedErr).toBeNull()
    const result = timed as { search_ms: number; chunks: { content: string }[] }
    expect(result.chunks.map((c) => c.content)).toEqual(['fragmento 1', 'fragmento 0', 'fragmento 2'])
    expect(typeof result.search_ms).toBe('number')
    expect(result.search_ms).toBeGreaterThanOrEqual(0)
  })

  it('ai_usage_logs acepta task_type network_roundtrip', async () => {
    const gerente = await signIn('gerente@duspine.test')
    const { data, error } = await gerente
      .from('ai_usage_logs')
      .insert({
        task_type: 'network_roundtrip',
        model: 'supabase',
        latency_ms: 160.5,
        success: true,
        metadata: { operacion: 'prueba-rls' },
      })
      .select('id')
      .single()
    expect(error).toBeNull()
    await admin.from('ai_usage_logs').delete().eq('id', data!.id)
  })

  it('upsert dos veces de (obra A, semana 3) deja una sola fila con el último valor', async () => {
    const gerente = await signIn('gerente@duspine.test')
    for (const actual of [10, 12.5]) {
      const { error } = await gerente.from('project_schedule').upsert(
        { project_id: projectA, week: 3, week_start: '2026-08-17', planned_progress: 15, actual_progress: actual },
        { onConflict: 'project_id,week' }
      )
      expect(error).toBeNull()
    }
    const { data } = await admin
      .from('project_schedule')
      .select('actual_progress')
      .eq('project_id', projectA)
      .eq('week', 3)
    expect(data).toHaveLength(1)
    expect(Number(data![0].actual_progress)).toBe(12.5)
  })
})
