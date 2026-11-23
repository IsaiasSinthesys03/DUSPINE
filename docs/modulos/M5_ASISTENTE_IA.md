# M5 – Asistente IA con citas (Hitos 2 y 3)

**Requisitos:** RF-M5-01 a RF-M5-09 · **Ruta:** `/dashboard/asistente` · **Permiso:** `asistente.usar`

## 1. Objetivo
Responder preguntas sobre los documentos de las obras usando solo los 3 fragmentos más parecidos, mostrar de qué documento y página salió la respuesta y medir cuánto tarda cada paso.

## 2. Interfaz

```text
Asistente IA                                              ● IA local activa (qwen3:1.7b)

Obra: [Todas ▾]
┌──────────────────────────────────────────────────────────────────────┐
│ ¿Por qué se atrasó la obra B?                                0/500   │
└──────────────────────────────────────────────────────────────────────┘
Sugerencias: [¿Por qué se atrasó la obra B?] [¿Cuál es el plan de recuperación de la obra B?] [¿Cómo va la obra C?]
                                                                [Preguntar]

── Respuesta ─────────────────────────────────────────────────────────
La obra B se atrasó por lluvias del 8 al 10 de septiembre que suspendieron
el colado de zapatas y por una entrega de solo 40% del concreto…

Fuentes
 1. ObraB_Bitacora_Sem06.pdf · página 1 · similitud 0.82   [ver fragmento]
 2. ObraB_Bitacora_Sem08.pdf · página 1 · similitud 0.79   [ver fragmento]
 3. ObraB_Reporte_Sem08.pdf  · página 2 · similitud 0.74   [ver fragmento]

Tiempos: Embedding de la pregunta 312 ms · Búsqueda 18 ms [< 200 ms ✔] · Respuesta del modelo 24,830 ms
Costo: $0.00 MXN (modelo local)
```

- "ver fragmento" abre un diálogo con el texto completo del fragmento.
- Mientras responde: el botón cambia a "Pensando…" con indicador; los tiempos de embedding y búsqueda se muestran en cuanto están listos (antes de que termine el modelo).
- Si se usó el respaldo: insignia amarilla "Respuesta de respaldo (el modelo no respondió a tiempo)".
- Historial de la sesión debajo (pregunta, respuesta resumida a 2 líneas, fuentes), en memoria del cliente.
- Si se llega con `?obra=<id>`, el selector viene preseleccionado.

## 3. Flujo y funciones

### 3.1 `features/asistente/actions.ts`
```ts
type AskInput = { question: string; projectId?: string | null }
type Source = { chunkId: string; documentName: string; page: number; similarity: number; content: string }
type AskResult = {
  ok: true
  answer: string
  sources: Source[]
  timings: { embedMs: number; searchMs: number; llmMs: number | null; searchWithinTarget: boolean }
  usedFallback: boolean
  noContext: boolean
} | { ok: false; error: string }

export async function askAssistant(input: AskInput): Promise<AskResult>
```
Pasos:
1. `requirePermission('asistente.usar')`.
2. Validar con zod: `question` 3–500 caracteres después de recortar; `projectId` uuid opcional que pertenezca a la organización.
3. **Embedding de la pregunta** (`t_embed`): `embedTexts([formatQuery(question)])` con la instrucción de §5. Registrar `query_embedding`.
4. **Búsqueda** (`t_search`): `supabase.rpc('match_document_chunks_timed', { query_embedding, match_count: 3, filter_project_id })` → `{ search_ms, chunks }`. El tiempo de búsqueda es `search_ms` (medido dentro de PostgreSQL con `clock_timestamp()`); registrar `vector_search` con `model: 'pgvector'` y `latencyMs: search_ms`. El tiempo total de la RPC (`timed()`) se registra aparte como `network_roundtrip` (`model: 'supabase'`, `metadata.operacion: 'busqueda'`), sin meta (`02_ARQUITECTURA.md` §4.5).
5. Si no hay fragmentos o la mejor similitud < `MIN_SIMILARITY` (0.30) → devolver `noContext: true` con el texto fijo "No encontré información sobre eso en los documentos cargados." y sin llamar al modelo.
6. **Respuesta** (`t_llm`): `ollamaChat({ system: SYSTEM_PROMPT, user: buildUserPrompt(question, chunks), timeoutMs: ASSISTANT_TIMEOUT_MS })`. Registrar `chat` con tokens.
7. Si falla (`OllamaUnavailableError`, `OllamaTimeoutError`, `OllamaModelMissingError`): buscar en el respaldo (`fallback.ts`).
   - Si coincide → `usedFallback: true`, `answer` del respaldo y `sources` **del respaldo** (documento y página). Registrar `chat` con `model: 'respaldo-json'`, `used_fallback: true`.
   - Si no coincide → `{ ok: false, error: 'El modelo local no respondió en 90 segundos. Intenta de nuevo o revisa que Ollama esté encendido.' }`.
8. **Limpieza de la respuesta:** quitar bloques `<think>…</think>` si aparecieran, recortar espacios. **Post-procesamiento (decisión del 2026-11-23):** si la respuesta empieza con "No encontré información" (normalizando acentos y mayúsculas, `isNoInfoAnswer`), se reemplaza por la frase fija "No encontré información sobre eso en los documentos cargados." y no se muestran fuentes (`noContext: true`). La regla de similitud mínima (paso 5) sigue siendo el primer filtro: con `qwen3-embedding` las similitudes quedan juntas (una pregunta fuera de tema dio 0.54 y una válida 0.55), así que el umbral solo no basta.
9. Devolver las fuentes de los fragmentos recuperados (paso 4), en orden de similitud. **Nunca** se extraen fuentes del texto del modelo.

> Para mostrar los tiempos de embedding y búsqueda antes de la respuesta (RF-M5-09, opcional), dividir en dos acciones: `retrieveContext()` (pasos 1–5) y `generateAnswer(contextId)` (pasos 6–8), o usar un Route Handler con streaming. La versión mínima puede ser una sola acción.

### 3.1.1 Filtro por obra (decisión del 2026-11-23)
La búsqueda usa `filter_project_id` cuando se sabe de qué obra se pregunta:
1. **Obra elegida** en el selector (o recibida con `?obra=<id>` desde el detalle de obra): se usa esa.
2. Si el selector está en "Todas", **`detectProject(question, projects)`** (`features/asistente/detect-project.ts`, función pura con pruebas) busca una mención en la pregunta:
   - "obra B" u "obras B" (sin distinguir mayúsculas), "ObraB" o "la B" (con el código en mayúscula, para no confundir "la a");
   - el nombre completo de la obra, o una palabra distintiva de su nombre (se descartan palabras genéricas como "obra", "residencial", "nave", "industrial", "puente", "vehicular", "km" y números): "Almendros" → A, "Periférico" → B, "Umán" → C;
   - la ubicación **no** cuenta ("Mérida" es de A y B).
   - Si menciona **más de una** obra, no se filtra.
3. Si no hay obra elegida ni detectada, se busca en todas.

La interfaz muestra qué filtro se usó: "Buscando en: Obra B" o "Buscando en: todas las obras", y si la obra se detectó en la pregunta o se eligió.

### 3.2 `features/asistente/search.ts`
- `formatQuery(question)` → `"Instruct: Dada una pregunta sobre una obra de construcción, recupera los fragmentos de documentos que la responden\nQuery: " + question` (solo si el modelo es Qwen3-Embedding; para `bge-m3` se envía la pregunta tal cual).
- `MIN_SIMILARITY = 0.30` y `TOP_K = 3` en `features/asistente/config.ts`.

### 3.3 `features/asistente/prompt.ts`

**Prompt de sistema** (texto exacto):
```text
Eres el asistente de Duspine, una plataforma de control de obra.
Respondes preguntas de gerentes y residentes de construcción en México.

Reglas:
1. Usa ÚNICAMENTE la información de los FRAGMENTOS que se te entregan. No uses conocimiento externo. Usa solo los fragmentos que respondan directamente la pregunta.
2. Si los fragmentos no contienen la respuesta, responde exactamente: "No encontré información sobre eso en los documentos cargados."
3. Responde en español, en un solo párrafo de máximo 80 palabras.
4. Incluye cifras, fechas y nombres tal como aparecen en los fragmentos.
5. Menciona entre corchetes el número del fragmento que respalda cada dato, por ejemplo [1] o [2].
6. No inventes documentos, páginas, cifras ni causas.
```

**Mensaje del usuario** (`buildUserPrompt`):
```text
FRAGMENTOS:
[1] (ObraB_Bitacora_Sem06.pdf, página 1)
<contenido del fragmento 1>

[2] (ObraB_Bitacora_Sem08.pdf, página 1)
<contenido del fragmento 2>

[3] (ObraB_Reporte_Sem08.pdf, página 2)
<contenido del fragmento 3>

PREGUNTA: ¿Por qué se atrasó la obra B?
```
Parámetros de Ollama: `temperature: 0.2`, `num_ctx: 4096`, `num_predict: 220`, `keep_alive: "30m"`, `stream: false` (o `true` si se implementa streaming). Con `qwen3:1.7b` se envía `think: false`; con el alterno `qwen3:4b-instruct-2507-q4_K_M` no se envía `think` (ver `02_ARQUITECTURA.md` §5).

En la UI, los marcadores `[1]`, `[2]`, `[3]` de la respuesta se convierten en enlaces que resaltan la fuente correspondiente.

### 3.4 `features/asistente/fallback.ts`
```ts
export function normalize(text: string): string   // minúsculas, sin acentos (NFD), sin signos, espacios simples
export function findFallback(question: string): FallbackEntry | null
```
- Lee `data/demo/respaldo_respuestas.json` una vez (se importa como JSON en build).
- Coincide si `normalize(question)` es igual a `normalize(pregunta)` o a alguna `variante`, o si la similitud de Jaccard de palabras es ≥ 0.6 con alguna de ellas.

## 4. Errores y mensajes

| Caso | Resultado |
|---|---|
| Pregunta < 3 o > 500 caracteres | Validación en el formulario: "Escribe una pregunta de 3 a 500 caracteres" |
| No hay documentos procesados | "Todavía no hay documentos procesados. Ve a Documentos y procésalos." (sin llamar a Ollama) |
| Ollama apagado al generar el embedding | Si la pregunta coincide con el respaldo, se usa el respaldo (con su insignia y sus fuentes). Si no coincide: "No se pudo conectar con Ollama en localhost:11434. Ejecuta \"ollama serve\"." |
| Modelo de chat sin descargar | Respaldo si coincide; si no: "Falta el modelo qwen3:1.7b. Ejecuta \"ollama pull qwen3:1.7b\"." |
| Timeout (90 s) | Respaldo si coincide; si no, el mensaje de §3.1 paso 7 |

## 5. Criterios de aceptación
- [ ] "¿Por qué se atrasó la obra B?" → la respuesta menciona al menos una de: lluvia, concreto, pilas/estribo, fierreros; y **todas** las fuentes listadas son documentos `ObraB_*` que existen, con página válida.
- [ ] Con el dataset cargado, **cada** tiempo de búsqueda mostrado es **< 200 ms** y el **promedio de 5 preguntas** es **< 200 ms**. El tiempo es `search_ms` (solo la ejecución en PostgreSQL); la latencia de red se registra aparte como `network_roundtrip` (`02_ARQUITECTURA.md` §4.5).
- [ ] "¿Qué temperatura hay en Mérida?" → "No encontré información sobre eso en los documentos cargados." y sin fuentes. La frase fija aparece **por similitud baja** (sin llamar al modelo) **o porque el modelo indica que no hay información** (post-procesamiento del paso 8; en ese caso sí hay tiempo de modelo).
- [ ] Con la obra C seleccionada, todas las fuentes son `ObraC_*`.
- [ ] Con Ollama apagado y la pregunta "¿Por qué se atrasó la obra B?", se muestra la respuesta de respaldo con su insignia.
- [ ] Cada pregunta agrega registros `query_embedding`, `vector_search`, `network_roundtrip` y `chat` en `ai_usage_logs`.
- [ ] El usuario `cabo@duspine.test` puede preguntar.

## 6. Pruebas
- Unitarias: `buildUserPrompt` (formato exacto con 3 fragmentos); `normalize` y `findFallback` (con acentos, mayúsculas, signos y variantes); limpieza de `<think>`; `isNoInfoAnswer`; `detectProject`.
- Integración (con Ollama simulado por `fetch` mock): flujo completo con similitud baja (sin modelo), con timeout (respaldo) y normal.
- E2E: pregunta de la obra B en la demo real (marcada para correr solo con `OLLAMA_E2E=1`).
