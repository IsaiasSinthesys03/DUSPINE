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

const roles = [
  { id: '00000000-0000-0000-0000-0000000000a1', organization_id: ORG_ID, key: 'gerente', display_name: 'Gerente',
    capabilities: ['obras.ver', 'datos.cargar', 'datos.eliminar', 'documentos.procesar', 'asistente.usar', 'metricas.ver'] },
  { id: '00000000-0000-0000-0000-0000000000a2', organization_id: ORG_ID, key: 'residente', display_name: 'Residente',
    capabilities: ['obras.ver', 'datos.cargar', 'documentos.procesar', 'asistente.usar', 'metricas.ver'] },
  { id: '00000000-0000-0000-0000-0000000000a3', organization_id: ORG_ID, key: 'cabo', display_name: 'Cabo',
    capabilities: ['obras.ver', 'asistente.usar'] },
]

const users = [
  { email: 'gerente@duspine.test', full_name: 'Mariana López (Gerente)', role_id: roles[0].id },
  { email: 'residente@duspine.test', full_name: 'Carlos Pérez (Residente)', role_id: roles[1].id },
  { email: 'cabo@duspine.test', full_name: 'Luis Canul (Cabo)', role_id: roles[2].id },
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
}

const count = async (table) => {
  const { count: n, error: e } = await admin.from(table).select('*', { count: 'exact', head: true }).eq(table === 'organizations' ? 'id' : 'organization_id', ORG_ID)
  check(e, `conteo de ${table}`)
  return n
}
console.log(`Cuentas de Auth: ${created} creadas, ${reused} reutilizadas`)
console.log(
  `Organización: ${await count('organizations')} · Roles: ${await count('roles')} · Usuarios: ${await count('users')} · Obras: ${await count('projects')}`
)
