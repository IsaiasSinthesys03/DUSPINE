// Datos semilla idempotentes: organización, 3 roles, 3 usuarios (con cuenta de Auth) y 3 obras.
import { createClient } from '@supabase/supabase-js'

process.loadEnvFile('.env.local')
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const secretKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !secretKey) {
  console.error('✘ Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local')
  process.exit(1)
}

const admin = createClient(url, secretKey, { auth: { autoRefreshToken: false, persistSession: false } })

const ORG_ID = '00000000-0000-0000-0000-000000000001'
const PASSWORD = 'Duspine2026!'

// Capacidades: docs/01_SRS.md §2.2 y docs/04b_BASE_DE_DATOS_OPERACION.md §5
const roles = [
  { id: '00000000-0000-0000-0000-0000000000a1', organization_id: ORG_ID, key: 'gerente', display_name: 'Gerente', is_system: true,
    capabilities: ['obras.ver', 'obras.editar', 'datos.cargar', 'datos.eliminar', 'documentos.procesar', 'asistente.usar', 'metricas.ver',
      'incidencias.registrar', 'incidencias.gestionar', 'incidencias.costos', 'incidencias.comentar', 'avance.capturar',
      'equipo.gestionar', 'roles.gestionar', 'config.editar'] },
  { id: '00000000-0000-0000-0000-0000000000a2', organization_id: ORG_ID, key: 'residente', display_name: 'Residente', is_system: true,
    capabilities: ['obras.ver', 'datos.cargar', 'documentos.procesar', 'asistente.usar', 'metricas.ver',
      'incidencias.registrar', 'incidencias.gestionar', 'incidencias.costos', 'incidencias.comentar', 'avance.capturar'] },
  { id: '00000000-0000-0000-0000-0000000000a3', organization_id: ORG_ID, key: 'cabo', display_name: 'Cabo', is_system: true,
    capabilities: ['obras.ver', 'asistente.usar', 'incidencias.registrar', 'incidencias.comentar'] },
]

const users = [
  { email: 'gerente@duspine.test', full_name: 'Mariana López', role_id: roles[0].id },
  { email: 'residente@duspine.test', full_name: 'Carlos Pérez', role_id: roles[1].id },
  { email: 'cabo@duspine.test', full_name: 'Luis Canul', role_id: roles[2].id },
]

const projects = [
  { organization_id: ORG_ID, code: 'A', name: 'Residencial Los Almendros', location: 'Mérida, Yucatán', start_date: '2026-08-03', end_date: '2026-11-27' },
  { organization_id: ORG_ID, code: 'B', name: 'Puente vehicular Periférico km 12', location: 'Mérida, Yucatán', start_date: '2026-08-03', end_date: '2026-11-27' },
  { organization_id: ORG_ID, code: 'C', name: 'Nave industrial Umán', location: 'Umán, Yucatán', start_date: '2026-08-03', end_date: '2026-11-27' },
]

function check(error, step) {
  if (error) {
    console.error(`✘ ${step}: ${error.message}`)
    process.exit(1)
  }
}

async function findAuthUserId(email) {
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 })
    check(error, 'listUsers')
    const found = data.users.find((u) => u.email?.toLowerCase() === email)
    if (found) return found.id
    if (data.users.length < 200) return null
  }
}

let { error } = await admin.from('organizations').upsert({ id: ORG_ID, name: 'Constructora Demo Duspine' })
check(error, 'organización')
;({ error } = await admin.from('roles').upsert(roles))
check(error, 'roles')
;({ error } = await admin.from('projects').upsert(projects, { onConflict: 'organization_id,code' }))
check(error, 'obras')

let created = 0
let reused = 0
const userIds = []
for (const u of users) {
  let id
  const res = await admin.auth.admin.createUser({
    email: u.email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: u.full_name },
  })
  if (res.error) {
    // Correo ya registrado → se reutiliza su id
    id = await findAuthUserId(u.email)
    if (!id) check(res.error, `crear ${u.email}`)
    reused++
  } else {
    id = res.data.user.id
    created++
  }
  ;({ error } = await admin
    .from('users')
    .upsert({ id, organization_id: ORG_ID, role_id: u.role_id, full_name: u.full_name, email: u.email }))
  check(error, `perfil de ${u.email}`)
  userIds.push(id)
}

// Equipo por obra: los 3 usuarios en las 3 obras (el cabo ve y registra incidencias en las 3)
const { data: demoProjects, error: projErr } = await admin
  .from('projects')
  .select('id')
  .eq('organization_id', ORG_ID)
  .in('code', projects.map((p) => p.code))
check(projErr, 'leer obras')
const members = demoProjects.flatMap((p) => userIds.map((user_id) => ({ organization_id: ORG_ID, project_id: p.id, user_id })))
;({ error } = await admin.from('project_members').upsert(members, { onConflict: 'project_id,user_id', ignoreDuplicates: true }))
check(error, 'equipo por obra')

const count = async (table) => {
  const { count: n, error: e } = await admin.from(table).select('*', { count: 'exact', head: true }).eq(table === 'organizations' ? 'id' : 'organization_id', ORG_ID)
  check(e, `conteo de ${table}`)
  return n
}
console.log(`Cuentas de Auth: ${created} creadas, ${reused} reutilizadas`)
console.log(
  `Organización: ${await count('organizations')} · Roles: ${await count('roles')} · Usuarios: ${await count('users')} · Obras: ${await count('projects')} · Equipo por obra: ${await count('project_members')}`
)
