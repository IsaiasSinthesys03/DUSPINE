# 02 – Arquitectura técnica del prototipo

## 1. Vista general

Todo corre en una sola laptop. No hay servicios en la nube.

```text
┌──────────────────────────── Laptop (sin internet) ────────────────────────────┐
│                                                                                │
│  Navegador ──► Next.js 16 (localhost:3000)                                     │
│                 │  Server Components / Server Actions / Route Handlers         │
│                 │                                                              │
│                 ├──► Supabase local (Docker)                                   │
│                 │      ├─ API REST/Auth  localhost:54321                       │
│                 │      ├─ PostgreSQL + pgvector  localhost:54322               │
│                 │      └─ Storage (bucket "documentos")                        │
│                 │                                                              │
│                 └──► Ollama (localhost:11434)                                  │
│                        ├─ qwen3-embedding:0.6b  → embeddings de 1024 dims      │
│                        └─ qwen3:4b              → respuestas del asistente     │
└────────────────────────────────────────────────────────────────────────────────┘
```

## 2. Decisiones técnicas

| Decisión | Elección | Alternativa descartada | Por qué |
|---|---|---|---|
| Framework | Next.js 16 App Router (se conserva) | Proyecto nuevo con FastAPI | Reutiliza autenticación, UI y conexión a Supabase ya probadas |
| Base de datos | Supabase local con pgvector | SQLite / ChromaDB | Es la misma base que usará producción; RLS y Auth incluidos |
| Modelo de chat | `qwen3:4b` en Ollama (Apache 2.0) | Gemini free tier, GPT-5 mini | Costo $0, sin internet, coherente con la vuelta técnica |
| Modelo chico | `qwen3:1.7b` | — | Para laptops de 8 GB de RAM |
| Embeddings | `qwen3-embedding:0.6b` (1024 dims) | `all-MiniLM-L6-v2` | Multilingüe; el MiniLM funciona mal en español |
| Respaldo de embeddings | `bge-m3` (1024 dims, MIT) | — | Mismo tamaño de vector: no cambia el esquema |
| Lectura de PDF | `unpdf` en Node (MIT) | `pypdf` en Python | Un solo entorno de ejecución |
| CSV | `papaparse` (MIT) | Parser manual | Maneja comillas, acentos y BOM |
| Procesamiento | Server Action síncrona, documento por documento | Cola de trabajos | 25 documentos caben en una sola ejecución |
| Medición | `performance.now()` en servidor | Medir en el navegador | El hito mide la lógica, no la red |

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
├── supabase/
│   ├── config.toml                    # project_id = "duspine_web"
│   ├── migrations/
│   │   └── 20261123000000_duspine_base.sql
│   └── seed.sql
├── scripts/
│   └── check-name.mjs                 # verifica 0 apariciones del nombre anterior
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
│   │   │   ├── queries.ts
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
│   │   ├── supabase/{server.ts,client.ts,admin.ts}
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
4. La UI muestra "Cargadas X de Y filas · Z errores" y la tabla de errores.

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
   - `t0 = performance.now()`;
   - consulta `project_schedule` de la organización y las incidencias abiertas por obra;
   - `evaluateRisk(filas, UMBRAL)` → `[{ project_id, semana_corte, planeado, real, desviacion, estado: 'riesgo'|'en_plan'|'sin_programa' }]`;
   - `ms = performance.now() - t0`;
   - registra en `ai_usage_logs` (`task_type='risk_rule'`, `model='regla'`).
2. Renderiza la tabla con semáforo y "Regla de riesgo: {ms} ms".

### 4.4 Pregunta al asistente (M5)
1. Server Action `askAssistant({ pregunta, project_id? })`.
2. `t_embed`: embedding de la pregunta con Ollama.
3. `t_search`: RPC `match_document_chunks(embedding, k=3, project_id)`.
4. Si la mejor similitud < 0.30 → respuesta fija "No encontré información…" (sin modelo).
5. `t_llm`: `POST /api/chat` a Ollama con el prompt de sistema + fragmentos + pregunta (timeout 90 s, `think: false`).
6. Si falla o se agota el tiempo → `fallback.ts` busca la pregunta en el respaldo JSON.
7. Devuelve `{ respuesta, fuentes: [{documento, pagina, similitud}], tiempos: {embed, search, llm}, respaldo: boolean }`.
8. Registra cada paso en `ai_usage_logs`.

## 5. Integración con Ollama

`src/lib/ollama.ts` expone dos funciones. La URL base sale de `OLLAMA_BASE_URL` (por defecto `http://localhost:11434`).

```ts
export async function ollamaEmbed(inputs: string[], model = process.env.OLLAMA_EMBED_MODEL ?? 'qwen3-embedding:0.6b'): Promise<number[][]>
// POST {base}/api/embed  body: { model, input: inputs }  → { embeddings: number[][] }
// Valida que cada vector tenga 1024 dimensiones; si no, lanza EmbeddingDimensionError.

export async function ollamaChat(opts: { system: string; user: string; model?: string; timeoutMs?: number }): Promise<{ content: string; ms: number; tokensIn?: number; tokensOut?: number }>
// POST {base}/api/chat  body: { model, stream: false, think: false,
//   options: { temperature: 0.2, num_ctx: 4096 },
//   messages: [{role:'system',content:system},{role:'user',content:user}] }
// Usa AbortController con timeoutMs (por defecto 90000).
// Lee prompt_eval_count y eval_count de la respuesta para tokens.
```

Errores tipados: `OllamaUnavailableError` (no conecta), `OllamaTimeoutError`, `OllamaModelMissingError` (HTTP 404 "model not found" → mensaje "Ejecuta `ollama pull <modelo>`").

> `think: false` desactiva el modo de razonamiento de Qwen3; sin esto el modelo escribe su razonamiento antes de responder y tarda varias veces más. Si la versión de Ollama no reconoce `think`, se agrega `/no_think` al final del mensaje del usuario.

## 6. Variables de entorno (`.env.local`)

```bash
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=<la que imprime `supabase start`>
SUPABASE_SERVICE_ROLE_KEY=<la que imprime `supabase start`>   # solo servidor
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_CHAT_MODEL=qwen3:4b          # qwen3:1.7b en laptops de 8 GB
OLLAMA_EMBED_MODEL=qwen3-embedding:0.6b
ASSISTANT_TIMEOUT_MS=90000
RISK_THRESHOLD=10
```

Se eliminan: `NEXT_PUBLIC_GEOAPIFY_API_KEY` y `NEXT_PUBLIC_APP_URL` (si no se usa). Se entrega un `.env.example` con estas claves y sin valores secretos.

## 7. Preparación del entorno (fase 0)

| Paso | Comando o acción | Verificación |
|---|---|---|
| 1 | Instalar Docker Desktop (Windows: con WSL2) | `docker ps` responde |
| 2 | Instalar Supabase CLI | `supabase --version` |
| 3 | Instalar Node.js 20 LTS | `node -v` ≥ 20 |
| 4 | Instalar Ollama | `ollama --version` |
| 5 | `ollama pull qwen3:4b` (o `qwen3:1.7b`) | `ollama list` lo muestra |
| 6 | `ollama pull qwen3-embedding:0.6b` (si falla: `ollama pull bge-m3`) | `ollama list` lo muestra |
| 7 | En `duspine_web`: `npm install` | sin errores |
| 8 | `supabase start` | imprime URL y llaves |
| 9 | Copiar llaves a `.env.local` | — |
| 10 | `supabase db reset` | aplica migración y seed |
| 11 | `npm run dev` y entrar como `gerente@duspine.test` | se ve el tablero vacío |

## 8. Dependencias

Se agregan: `unpdf`, `papaparse`, `@types/papaparse`, `vitest`, `@vitest/coverage-v8`, `@playwright/test`.
Se eliminan (ver `03_REFACTORIZACION.md`): `maplibre-gl`, `idb`, `idb-keyval`, `react-day-picker` (si ya no se usa).
