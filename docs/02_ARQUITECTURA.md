# 02 – Arquitectura técnica del prototipo

## 1. Vista general

La aplicación y la IA corren en la laptop. La base de datos, Auth y Storage están en un proyecto de Supabase en la nube (plan gratuito). No se usa Docker ni la Supabase CLI.

```text
┌──────────────────────────── Laptop ───────────────────────────────┐
│                                                                    │
│  Navegador ──► Next.js 16 (localhost:3000)                         │
│                 │  Server Components / Server Actions              │
│                 │                                                  │
│                 ├──► Ollama (localhost:11434)                      │
│                 │      ├─ qwen3-embedding:0.6b → 1024 dims         │
│                 │      └─ qwen3:1.7b           → respuestas        │
│                 │                                                  │
│  scripts/*.mjs ─┤  (db:migrate, db:seed, db:backup vía DATABASE_URL)│
└─────────────────┼──────────────────────────────────────────────────┘
                  │ HTTPS / PostgreSQL (internet)
                  ▼
┌──────── Supabase en la nube (plan gratuito) ────────┐
│  API REST/Auth · PostgreSQL + pgvector · Storage    │
│  (bucket "documentos") · Session pooler (:5432)     │
└─────────────────────────────────────────────────────┘
```

## 2. Decisiones técnicas

| Decisión | Elección | Alternativa descartada | Por qué |
|---|---|---|---|
| Framework | Next.js 16 App Router (se conserva) | Proyecto nuevo con FastAPI | Reutiliza autenticación, UI y conexión a Supabase ya probadas |
| Base de datos | Supabase en la nube (plan gratuito) con pgvector | Supabase local con Docker, SQLite / ChromaDB | Sin Docker en la laptop; es la misma base que usará producción; RLS, Auth y Storage incluidos; costo $0 |
| Migraciones | `scripts/db-migrate.mjs` con `pg` y tabla `schema_migrations` | Supabase CLI | No requiere instalar la CLI; control explícito y transaccional |
| Usuarios semilla | `scripts/seed.mjs` con `auth.admin.createUser` (supabase-js) | `INSERT` directo en `auth.users` | Es la vía soportada por Supabase en la nube y no depende de columnas internas de `auth` |
| Modelo de chat | `qwen3:1.7b` en Ollama con `think: false` (Apache 2.0) | Gemini free tier, GPT-5 mini | Costo $0, corre local, coherente con la vuelta técnica |
| Modelo alterno | `qwen3:4b-instruct-2507-q4_K_M` (Qwen3-4B-Instruct-2507, sin `think`) | — | Respuestas algo más precisas, pero ~35 s por respuesta en una laptop sin GPU |
| Embeddings | `qwen3-embedding:0.6b` (1024 dims) | `all-MiniLM-L6-v2` | Multilingüe; el MiniLM funciona mal en español |
| Respaldo de embeddings | `bge-m3` (1024 dims, MIT) | — | Mismo tamaño de vector: no cambia el esquema |
| Lectura de PDF | `unpdf` en Node (MIT) | `pypdf` en Python | Un solo entorno de ejecución |
| CSV | `papaparse` (MIT) | Parser manual | Maneja comillas, acentos y BOM |
| Procesamiento | Server Action síncrona, documento por documento | Cola de trabajos | 25 documentos caben en una sola ejecución |
| Medición | `performance.now()` en servidor | Medir en el navegador | El hito mide la lógica, no la red: la regla mide solo `evaluateRisk` y la búsqueda su ejecución en PostgreSQL; la latencia servidor → Supabase se registra aparte como `network_roundtrip`, sin meta (§4.5) |

## 3. Estructura de carpetas objetivo

```text
duspine_web/
├── CLAUDE.md
├── docs/                              # esta documentación
├── data/demo/                         # dataset de prueba (05_DATASET_PRUEBA.md)
│   ├── programa_obra.csv
│   ├── incidencias.csv
│   ├── documentos/                    # 25 archivos
│   └── respaldo_respuestas.json
├── backups/                           # salida de db:backup (en .gitignore)
├── supabase/
│   ├── config.toml                    # solo referencia: project_id = "duspine_web", site_url
│   └── migrations/
│       └── 20261123000000_duspine_base.sql
├── scripts/
│   ├── check-name.mjs                 # verifica 0 apariciones del nombre anterior
│   ├── db-migrate.mjs                 # aplica migraciones pendientes con pg
│   ├── db-backup.mjs                  # pg_dump → backups/AAAA-MM-DD_HHmm.sql
│   ├── seed.mjs                       # organización, roles, usuarios (admin.createUser) y obras
│   └── gen-types.mjs                  # lee DATABASE_URL de .env.local y llama a supabase gen types
├── src/
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── page.tsx                   # redirige a /dashboard o /login
│   │   ├── login/page.tsx
│   │   ├── forgot-password/page.tsx
│   │   ├── reset-password/page.tsx
│   │   ├── auth/{actions.ts,callback/route.ts}
│   │   └── dashboard/
│   │       ├── layout.tsx             # sidebar + header
│   │       ├── page.tsx               # tablero (M4)
│   │       ├── obras/[id]/page.tsx    # detalle (M4)
│   │       ├── carga/page.tsx         # M2
│   │       ├── documentos/page.tsx    # M3
│   │       ├── asistente/page.tsx     # M5
│   │       └── metricas/page.tsx      # M6
│   ├── features/
│   │   ├── obras/
│   │   │   └── queries.ts             # listProjects, getProject (lista y detalle)
│   │   ├── carga/
│   │   │   ├── schemas.ts             # zod de cada fila de CSV
│   │   │   ├── parse-csv.ts           # papaparse + validación (pura)
│   │   │   ├── actions.ts             # Server Actions de importación
│   │   │   └── components/
│   │   ├── documentos/
│   │   │   ├── extract-text.ts        # unpdf / txt → páginas
│   │   │   ├── chunk-text.ts          # fragmentador (puro)
│   │   │   ├── embed.ts               # llamada a Ollama embeddings
│   │   │   ├── actions.ts
│   │   │   └── components/
│   │   ├── riesgo/
│   │   │   ├── config.ts              # UMBRAL_DESVIACION = 10
│   │   │   ├── evaluate-risk.ts       # regla (pura)
│   │   │   ├── queries.ts             # getProjectRiskBoard, getProjectDetail (usa features/obras)
│   │   │   └── components/
│   │   ├── asistente/
│   │   │   ├── prompt.ts              # prompt de sistema
│   │   │   ├── search.ts              # embedding + match_document_chunks
│   │   │   ├── answer.ts              # llamada a Ollama chat + respaldo
│   │   │   ├── fallback.ts            # lectura de respaldo_respuestas.json
│   │   │   ├── actions.ts
│   │   │   └── components/
│   │   └── metricas/
│   │       ├── log-usage.ts
│   │       ├── queries.ts
│   │       └── components/
│   ├── lib/
│   │   ├── supabase/{server.ts,client.ts,admin.ts}   # admin.ts con import 'server-only'
│   │   ├── auth/permissions.ts        # requirePermission / hasPermission
│   │   ├── ollama.ts
│   │   ├── timing.ts
│   │   └── utils.ts
│   ├── components/
│   │   ├── ui/                        # shadcn (se conserva)
│   │   └── layout/                    # sidebar, header, no-permission
│   ├── proxy.ts                       # protección de rutas (Next 16)
│   └── types/supabase.ts              # generado
└── tests/
    ├── unit/                          # Vitest
    ├── db/                            # test:db (RLS y permisos)
    └── e2e/                           # Playwright
```

## 4. Flujos de datos

### 4.1 Carga de CSV (M2)
1. El usuario arrastra el CSV → el componente de cliente lo lee como texto.
2. Server Action `previewCsv(tipo, texto)` → `parse-csv.ts` devuelve `{ filas_validas, errores, total }` (sin guardar).
3. El usuario confirma → Server Action `importCsv(tipo, texto, nombre_archivo)`:
   - vuelve a validar (nunca confiar en la vista previa);
   - resuelve `obra` (A/B/C) → `project_id` por `projects.code`;
   - hace `upsert` (programa por `project_id, semana`; incidencias por `project_id, fecha, titulo`);
   - inserta un registro en `import_batches`;
   - `revalidatePath('/dashboard')` y `revalidatePath('/dashboard/carga')`.
4. La UI muestra "Se cargaron X de Y filas · Z errores" y la tabla de errores.

### 4.2 Subida y procesamiento de documentos (M2 + M3)
1. Subida: el cliente envía los archivos → Server Action `uploadDocuments(formData)` → Storage `documentos/{organization_id}/{project_code}/{archivo}` → fila en `documents` con `status = 'pendiente'`.
2. Procesamiento: botón → Server Action `processPendingDocuments()` (usa el cliente admin):
   - por cada documento `pendiente`: `status = 'procesando'`;
   - descarga el archivo de Storage → `extract-text.ts` → `[{ page, text }]`;
   - `chunk-text.ts` → `[{ chunk_index, page, content }]`;
   - `embed.ts` envía los fragmentos en lotes de 16 a `POST /api/embed` de Ollama;
   - inserta en `document_chunks`; actualiza `documents` (`status='listo'`, `pages`, `chunk_count`, `processing_ms`);
   - registra en `ai_usage_logs` (`task_type='document_processing'`).
3. Ante un error: `status='error'`, `error_message`, y continúa con el siguiente documento.

### 4.3 Regla de riesgo (M4)
1. El tablero (Server Component) llama a `getProjectRiskBoard()`:
   - `t_red0 = performance.now()`; consulta `project_schedule` de la organización y las incidencias abiertas por obra; `red_ms = performance.now() - t_red0`;
   - `t0 = performance.now()`; `evaluateRisk(filas, UMBRAL)` → `[{ project_id, semana_corte, planeado, real, desviacion, estado: 'riesgo'|'en_plan'|'sin_programa' }]`; `ms = performance.now() - t0` (solo el cálculo, ver §4.5);
   - registra en `ai_usage_logs` `task_type='risk_rule'` (`model='regla'`, `latency_ms = ms`) y `task_type='network_roundtrip'` (`model='supabase'`, `latency_ms = red_ms`).
2. Renderiza la tabla con semáforo y "Regla de riesgo: {ms} ms".

### 4.4 Pregunta al asistente (M5)
1. Server Action `askAssistant({ pregunta, project_id? })`.
2. `t_embed`: embedding de la pregunta con Ollama.
3. `t_search`: RPC `match_document_chunks_timed(embedding, k=6, project_id)` (fase 19; antes `k=3`); el tiempo de búsqueda es `search_ms` (medido dentro de PostgreSQL, ver §4.5) y el tiempo total de la RPC se registra como `network_roundtrip`.
4. Si la mejor similitud < 0.30 → respuesta fija "No encontré información…" (sin modelo).
5. `t_llm`: `POST /api/chat` a Ollama con el prompt de sistema + fragmentos + pregunta (timeout 90 s, `think: false`, `num_predict: 220`, `keep_alive: 30m`).
6. Si falla o se agota el tiempo → `fallback.ts` busca la pregunta en el respaldo JSON.
7. Devuelve `{ respuesta, fuentes: [{documento, pagina, similitud}], tiempos: {embed, search, llm}, respaldo: boolean }`.
8. Registra cada paso en `ai_usage_logs`.

### 4.5 Medición del Hito 2 (decisión del 2026-11-23)

La base está en Supabase en la nube y la ida y vuelta servidor → Supabase tarda ~60 ms por consulta directa y ~170 ms por la API (medido en la fase 2). Para que la meta de < 200 ms mida la lógica y no la red:

| Medición | Qué incluye | Meta |
|---|---|---|
| Regla de riesgo (`risk_rule`) | Solo `evaluateRisk(filas, UMBRAL)`, medido con `performance.now()` en el servidor. **No** incluye la consulta a la base. | < 200 ms |
| Búsqueda vectorial (`vector_search`) | Solo la ejecución dentro de PostgreSQL: `match_document_chunks_timed` devuelve `search_ms`, medido con `clock_timestamp()` alrededor de la consulta. | < 200 ms |
| Red (`network_roundtrip`) | Tiempo total servidor → Supabase → servidor de la consulta del tablero y de la RPC de búsqueda, medido con `performance.now()`. `metadata.operacion` = `tablero` o `busqueda`. `model = 'supabase'`. | Sin meta (solo se reporta) |

`match_document_chunks` conserva su firma. `match_document_chunks_timed(query_embedding, match_count, filter_project_id)` es una envolvente que devuelve `jsonb`: `{ "search_ms": 12.34, "chunks": [ {chunk_id, document_id, file_name, project_id, page_number, content, similarity} ] }`. Migración: `supabase/migrations/20261123000100_medicion_hito2.sql`.

**Fase 19:** al generar la respuesta se leen además los fragmentos vecinos (anterior y siguiente del mismo documento) de los 2 mejores, con una consulta normal a `document_chunks`. Esa consulta **no** forma parte de `search_ms` ni de la meta de 200 ms; se registra como `metadata.vecinos_ms` del registro `chat`.


## 5. Integración con Ollama

`src/lib/ollama.ts` expone dos funciones. La URL base sale de `OLLAMA_BASE_URL` (por defecto `http://localhost:11434`).

```ts
export async function ollamaEmbed(inputs: string[], model = process.env.OLLAMA_EMBED_MODEL ?? 'qwen3-embedding:0.6b'): Promise<number[][]>
// POST {base}/api/embed  body: { model, input: inputs }  → { embeddings: number[][] }
// Valida que cada vector tenga 1024 dimensiones; si no, lanza EmbeddingDimensionError.

export async function ollamaChat(opts: { system: string; user: string; model?: string; timeoutMs?: number }): Promise<{ content: string; ms: number; tokensIn?: number; tokensOut?: number }>
// POST {base}/api/chat  body: { model, stream: false, think: false, keep_alive: "30m",
//   options: { temperature: 0.2, num_ctx: 4096, num_predict: 220 },
//   messages: [{role:'system',content:system},{role:'user',content:user}] }
// Usa AbortController con timeoutMs (por defecto 90000).
// Lee prompt_eval_count y eval_count de la respuesta para tokens.
```

Errores tipados: `OllamaUnavailableError` (no conecta), `OllamaTimeoutError`, `OllamaModelMissingError` (HTTP 404 "model not found" → mensaje "Ejecuta `ollama pull <modelo>`").

> **Modelo de chat (decisión del 2026-11-23):** la etiqueta `qwen3:4b` de Ollama apunta hoy a **Qwen3-4B-Thinking-2507**, que siempre razona: ignora `think: false` y `/no_think`, y en una laptop sin GPU (~5.5 tokens/s) el razonamiento solo superaba los 90 s. Se usa **`qwen3:4b-instruct-2507-q4_K_M`** (Qwen3-4B-Instruct-2507), que no razona, por lo que **no** se envía `think` ni `/no_think`. Para acelerar: `num_predict: 220` (tope de salida; el prompt pide máximo 80 palabras y usar solo los fragmentos que respondan la pregunta) y `keep_alive: "30m"` (el modelo se queda en memoria entre preguntas). Si la respuesta pasa de 60 s, la alternativa es `qwen3:1.7b` con `think: false`.
>
> **Modelo elegido (comparación del 2026-11-23, mismo prompt, 3 preguntas de `05_DATASET_PRUEBA.md` §6, tras calentamiento):** `qwen3:1.7b` con `think: false` respondió correcto y citó bien en 15.3 s, 14.3 s y 6.8 s; `qwen3:4b-instruct-2507-q4_K_M` tardó 35.4 s, 37.3 s y 14.4 s con respuestas algo más precisas en cifras y fechas. Como el de 1.7B cumple en menos de 30 s, es el modelo de chat. `think: false` se envía solo a modelos Qwen3 híbridos (`thinkParamFor` en `lib/ollama.ts`); las variantes instruct no lo reciben.

## 6. Variables de entorno (`.env.local`)

Los valores se copian del panel del proyecto de Supabase (Project Settings → API y Database → Connection string → Session pooler). **Nunca se pegan en el chat ni se versionan.**

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=                  # solo servidor y scripts
DATABASE_URL=                               # Session pooler: postgresql://postgres.<ref>:<pass>@aws-0-<region>.pooler.supabase.com:5432/postgres
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_CHAT_MODEL=qwen3:1.7b   # alterno: qwen3:4b-instruct-2507-q4_K_M
OLLAMA_EMBED_MODEL=qwen3-embedding:0.6b
ASSISTANT_TIMEOUT_MS=90000
RISK_THRESHOLD=10
```

Se eliminan: `NEXT_PUBLIC_GEOAPIFY_API_KEY` y `NEXT_PUBLIC_APP_URL` (si no se usa). Se entrega un `.env.example` con estas claves y **sin valores**. `.gitignore` ignora `.env*` salvo `!.env.example`.

### 6.1 Scripts de base de datos

| Script | Archivo | Qué hace |
|---|---|---|
| `db:migrate` | `scripts/db-migrate.mjs` | Lee `DATABASE_URL` con `process.loadEnvFile('.env.local')`. Crea `public.schema_migrations (filename text primary key, applied_at timestamptz default now())` si no existe, con RLS activada y sin políticas (no se expone por la API). Ejecuta en orden alfabético los `.sql` de `supabase/migrations/` que no estén registrados, cada uno en su propia transacción (`begin` → SQL → `insert into schema_migrations` → `commit`). Imprime cada archivo aplicado; ante el primer error hace `rollback`, muestra el error y termina con código 1. |
| `db:seed` | `scripts/seed.mjs` | Con supabase-js y `SUPABASE_SERVICE_ROLE_KEY`: inserta organización, roles y obras con `upsert` (ids fijos de `04_BASE_DE_DATOS.md` §4); crea los 3 usuarios con `auth.admin.createUser({ email, password: 'Duspine2026!', email_confirm: true, user_metadata: { full_name } })`; si el correo ya existe, reutiliza su id; inserta `public.users` con `upsert`. Ejecutarlo dos veces no duplica nada. |
| `db:backup` | `scripts/db-backup.mjs` | `pg_dump "$DATABASE_URL" --no-owner --no-privileges -f backups/AAAA-MM-DD_HHmm.sql`. Requiere `pg_dump` con versión ≥ a la del servidor. `backups/` está en `.gitignore`. |
| `gen-types` | `scripts/gen-types.mjs` | Carga `.env.local` y ejecuta `npx supabase gen types typescript --db-url "$DATABASE_URL" --schema public > src/types/supabase.ts` (la CLI se descarga con `npx`, no se instala). Se usa un script `.mjs` porque `$DATABASE_URL` no se expande en los scripts de npm en Windows y npm no lee `.env.local`. **Alternativa** si `--db-url` exige Docker en la versión de la CLI: `--project-id <ref>` con `SUPABASE_ACCESS_TOKEN` (token personal) en `.env.local`. |
| `test:db` | `tests/db/rls.test.ts` | Pruebas de `04_BASE_DE_DATOS.md` §5 contra la base en la nube; crea y **borra al final** la organización y el usuario de prueba. |

## 7. Preparación del entorno (fase 0)

| Paso | Comando o acción | Verificación |
|---|---|---|
| 1 | Instalar Node.js 20 LTS (≥ 20.12) | `node -v` ≥ 20.12 |
| 2 | Instalar Ollama | `ollama --version` |
| 3 | `ollama pull qwen3:1.7b` | `ollama list` lo muestra |
| 4 | `ollama pull qwen3-embedding:0.6b` (si falla: `ollama pull bge-m3`) | `ollama list` lo muestra |
| 5 | Instalar el cliente de PostgreSQL (para `pg_dump`) | `pg_dump --version` |
| 6 | Crear un proyecto nuevo de Supabase (plan gratuito) | el panel muestra el proyecto |
| 7 | Panel → Authentication: Site URL `http://localhost:3000`, desactivar "Confirm email" | — |
| 8 | Llenar `.env.local` con las 4 credenciales (§6) | — |
| 9 | En `duspine_web`: `npm install` | sin errores |
| 10 | `npm run db:migrate` y `npm run db:seed` | imprime migraciones aplicadas y usuarios creados |
| 11 | `npm run dev` y entrar como `gerente@duspine.test` | se ve el tablero vacío |

> El plan gratuito pausa el proyecto tras 7 días sin actividad: reactivarlo desde el panel antes de cada sesión de trabajo y de la demo.

## 8. Dependencias

Se agregan: `unpdf`, `papaparse`, `@supabase/supabase-js`, `server-only`; de desarrollo: `@types/papaparse`, `vitest`, `@vitest/coverage-v8`, `@playwright/test`, `pdf-lib` (fase 5). Se conserva `pg` (desarrollo). **No** se instala la Supabase CLI (solo se invoca con `npx` en `gen-types`).

Scripts de `package.json`: `dev`, `build`, `start`, `lint`, `test`, `test:e2e`, `test:db`, `check:name`, `db:migrate`, `db:seed`, `db:backup`, `gen-types`.
Se eliminan (ver `03_REFACTORIZACION.md`): `maplibre-gl`, `idb`, `idb-keyval`, `react-day-picker` (si ya no se usa).
