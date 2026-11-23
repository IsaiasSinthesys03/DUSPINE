// Aplica en orden las migraciones pendientes de supabase/migrations/ contra DATABASE_URL.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import pg from 'pg'

process.loadEnvFile('.env.local')
const { DATABASE_URL } = process.env
if (!DATABASE_URL) {
  console.error('✘ Falta DATABASE_URL en .env.local')
  process.exit(1)
}

const dir = join('supabase', 'migrations')
const client = new pg.Client({ connectionString: DATABASE_URL })
await client.connect()

try {
  await client.query(`
    create table if not exists public.schema_migrations (
      filename text primary key,
      applied_at timestamptz not null default now()
    );
    alter table public.schema_migrations enable row level security;
  `)

  const { rows } = await client.query('select filename from public.schema_migrations')
  const applied = new Set(rows.map((r) => r.filename))
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
  const pending = files.filter((f) => !applied.has(f))

  if (pending.length === 0) {
    console.log(`✔ Sin migraciones pendientes (${applied.size} aplicadas)`)
  }

  for (const file of pending) {
    const sql = readFileSync(join(dir, file), 'utf8')
    try {
      await client.query('begin')
      await client.query(sql)
      await client.query('insert into public.schema_migrations (filename) values ($1)', [file])
      await client.query('commit')
      console.log(`✔ Aplicada: ${file}`)
    } catch (err) {
      await client.query('rollback')
      console.error(`✘ Error en ${file}: ${err.message}`)
      process.exitCode = 1
      break
    }
  }
} finally {
  await client.end()
}
