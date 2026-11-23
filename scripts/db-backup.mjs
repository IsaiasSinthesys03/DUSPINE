// Respaldo de la base con pg_dump en backups/AAAA-MM-DD_HHmm.sql
import { mkdirSync, statSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

process.loadEnvFile('.env.local')
const { DATABASE_URL } = process.env
if (!DATABASE_URL) {
  console.error('✘ Falta DATABASE_URL en .env.local')
  process.exit(1)
}

const d = new Date()
const pad = (n) => String(n).padStart(2, '0')
const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`
const file = `backups/${stamp}.sql`
mkdirSync('backups', { recursive: true })

// La URL va como argumento (no por shell) para no exponerla en la salida
const res = spawnSync('pg_dump', [DATABASE_URL, '--no-owner', '--no-privileges', '-f', file], {
  stdio: ['ignore', 'inherit', 'pipe'],
  encoding: 'utf8',
})

if (res.error) {
  console.error(`✘ No se pudo ejecutar pg_dump: ${res.error.message}`)
  process.exit(1)
}
if (res.status !== 0) {
  console.error(`✘ pg_dump terminó con código ${res.status}`)
  console.error(res.stderr.replace(/postgres(ql)?:\/\/\S+/g, '<DATABASE_URL>'))
  process.exit(1)
}
console.log(`✔ Respaldo creado: ${file} (${statSync(file).size} bytes)`)
