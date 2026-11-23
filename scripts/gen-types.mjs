// Regenera src/types/supabase.ts desde el proyecto de Supabase en la nube.
// Usa --project-id con SUPABASE_ACCESS_TOKEN (la variante --db-url exige Docker en la CLI).
import { writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

process.loadEnvFile('.env.local')
const { SUPABASE_PROJECT_ID, SUPABASE_ACCESS_TOKEN } = process.env
if (!SUPABASE_PROJECT_ID || !SUPABASE_ACCESS_TOKEN) {
  console.error('✘ Faltan SUPABASE_PROJECT_ID o SUPABASE_ACCESS_TOKEN en .env.local')
  process.exit(1)
}

if (!/^[a-z0-9]+$/.test(SUPABASE_PROJECT_ID)) {
  console.error('✘ SUPABASE_PROJECT_ID debe ser el ref del proyecto (solo minúsculas y números)')
  process.exit(1)
}

// Comando completo como texto: npx es un .cmd en Windows y requiere shell.
// El token viaja por la variable de entorno, no en el comando.
const cmd = `npx --yes supabase gen types typescript --project-id ${SUPABASE_PROJECT_ID} --schema public`
const res = spawnSync(cmd, { encoding: 'utf8', shell: true, env: process.env, maxBuffer: 20 * 1024 * 1024 })

if (res.status !== 0 || !res.stdout.trim()) {
  console.error(`✘ gen types terminó con código ${res.status}`)
  console.error(res.stderr)
  process.exit(1)
}
writeFileSync('src/types/supabase.ts', res.stdout)
console.log(`✔ Tipos generados en src/types/supabase.ts (${res.stdout.split('\n').length} líneas)`)
