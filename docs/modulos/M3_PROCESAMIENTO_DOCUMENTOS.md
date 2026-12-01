# M3 – Procesamiento de documentos (Hito 1)

**Requisitos:** RF-M3-01 a RF-M3-08 · **Ruta:** `/dashboard/documentos` · **Permiso:** `documentos.procesar`

## 1. Objetivo
Convertir cada documento subido en fragmentos de texto con su página y su embedding, listos para que el asistente (M5) los busque.

## 2. Interfaz

```text
Documentos                                   [Procesar documentos pendientes (12)]
Filtro: [Todas las obras ▾] [Todos los estados ▾]

Archivo                          Obra  Páginas  Fragmentos  Estado        Tiempo
ObraB_Bitacora_Sem06.pdf         B     2        6           ● Listo       1,840 ms
ObraB_Oficio_CambioEstribo.txt   B     1        3           ● Procesando  —
ObraA_Reporte_Sem08.pdf          A     —        —           ○ Pendiente   —
ObraC_Escaneado.pdf              C     —        —           ● Error  [Reintentar]
                                                  "El PDF no contiene texto seleccionable"
Totales: 25 documentos · 25 listos · 0 con error · 140 fragmentos
```

- El botón muestra cuántos pendientes hay; está deshabilitado si son 0 o si Ollama está apagado (con tooltip explicando por qué).
- Durante el proceso: barra de progreso "Procesando 7 de 25…" y la tabla se actualiza documento por documento (consultando cada 1.5 s con `router.refresh()` mientras haya documentos en `procesando`).
- Al hacer clic en un documento listo se abre un panel lateral con sus fragmentos: número, página y las primeras 200 letras de cada uno.

## 3. Funciones

### `features/documentos/extract-text.ts`
```ts
type PageText = { page: number; text: string }
export async function extractText(bytes: Uint8Array, mimeType: 'application/pdf' | 'text/plain'): Promise<PageText[]>
```
- PDF: `import { extractText as pdfExtract, getDocumentProxy } from 'unpdf'`; `pdfExtract(pdf, { mergePages: false })` devuelve un arreglo por página. Página = índice + 1.
- TXT: se decodifica UTF-8; si contiene el carácter de salto de página `\f`, se divide por él; si no, todo es la página 1.
- Limpieza por página: unir palabras cortadas con guion al final de línea (`-\n`), reemplazar saltos de línea simples por espacio, colapsar espacios repetidos y recortar.
- Si la suma de texto de todas las páginas tiene menos de 20 caracteres → lanzar `NoTextError` ("El PDF no contiene texto seleccionable").

### `features/documentos/chunk-text.ts` (pura)
```ts
type Chunk = { chunkIndex: number; page: number; content: string }
export function chunkPages(pages: PageText[], opts = { size: 500, overlap: 80 }): Chunk[]
```
Algoritmo:
1. Procesar página por página (un fragmento nunca mezcla dos páginas, para que la cita sea exacta).
2. Si el texto de la página mide ≤ `size`, es un solo fragmento.
3. Si no: tomar `size` caracteres; si el corte cae a mitad de palabra, retroceder hasta el último espacio; preferir cortar al final de una oración (`. `) si está en los últimos 120 caracteres de la ventana.
4. El siguiente fragmento empieza `overlap` caracteres antes del corte (ajustado al inicio de una palabra).
5. Descartar fragmentos de menos de 40 caracteres, salvo si es el único de la página.
6. `chunkIndex` es consecutivo en todo el documento (0, 1, 2…).

### `features/documentos/embed.ts`
```ts
export async function embedTexts(texts: string[]): Promise<number[][]>
```
- Usa `ollamaEmbed` de `lib/ollama.ts`, en lotes de 16.
- Valida 1024 dimensiones; si no coinciden → `EmbeddingDimensionError` ("El modelo de embeddings devolvió N dimensiones; se esperaban 1024. Revisa OLLAMA_EMBED_MODEL").
- Prefijo: para Qwen3-Embedding, los **documentos** se envían sin instrucción y las **preguntas** (M5) con la instrucción `Instruct: Dada una pregunta sobre una obra de construcción, recupera los fragmentos de documentos que la responden\nQuery: {pregunta}`.

### `features/documentos/actions.ts`
```ts
processPendingDocuments(): Promise<{ ok: true; procesados: number; conError: number; ms: number } | { ok: false; error: string }>
retryDocument(documentId: string): Promise<{ ok: boolean; error?: string }>
listDocuments(filters?: { projectId?: string; status?: string }): Promise<DocumentRow[]>
getDocumentChunks(documentId: string): Promise<ChunkPreview[]>
```
`processPendingDocuments`:
1. `requirePermission('documentos.procesar')`; obtener `ctx`.
2. Verificar Ollama (`GET /api/tags`); si no responde → `{ ok: false, error: 'No se pudo conectar con Ollama en localhost:11434. Ejecuta "ollama serve".' }` sin cambiar estados.
3. Leer los documentos `pendiente` de la organización (orden por nombre).
4. Para cada uno, **en serie** (no en paralelo, para no saturar la laptop):
   1. `t0 = performance.now()`; `status='procesando'`.
   2. Descargar de Storage con el cliente admin.
   3. `extractText` → `chunkPages` → `embedTexts`.
   4. Borrar fragmentos previos del documento e insertar los nuevos (cliente admin, con `organization_id` y `project_id` explícitos), en lotes de 50.
   5. `status='listo'`, `pages`, `chunk_count`, `processing_ms`, `processed_at`.
   6. `logUsage({ taskType: 'document_processing', model: OLLAMA_EMBED_MODEL, latencyMs, success: true, metadata: { documento, paginas, fragmentos } })`.
   7. Si algo falla: `status='error'`, `error_message` con el mensaje en español, `logUsage(success:false)` y **continuar** con el siguiente.
5. `revalidatePath('/dashboard/documentos')` y `revalidatePath('/dashboard/carga')`.

> El cliente admin se usa solo dentro de esta acción y después de verificar el permiso del usuario. Nunca se expone al navegador.

> Next.js corta las Server Actions largas según la configuración de la plataforma; en local no hay límite práctico, pero para que la UI vea el avance, la acción procesa los documentos y la página consulta el estado mientras tanto. Si se prefiere, se puede procesar **un documento por llamada** y que el cliente llame en bucle hasta que no queden pendientes (opción recomendada si aparecen timeouts).

### Notas de implementación (fase 5)
- **Un documento por llamada:** la interfaz llama `processNextPendingDocument()` en bucle (opción recomendada arriba) y muestra "Procesando N de M…". `processPendingDocuments()` usa la misma función para procesar todo en serie.
- **Reserva atómica:** cada documento pasa de `pendiente` a `procesando` con una actualización condicionada (`where status = 'pendiente'`), así dos pestañas no procesan el mismo documento.
- **Reintentos por red:** una falla momentánea de conexión con Supabase u Ollama ("fetch failed") se reintenta hasta 3 veces. Los errores propios del documento (PDF sin texto, dañado, dimensión incorrecta) no se reintentan. Se agregó tras observar un "fetch failed" aislado al borrar fragmentos durante la prueba de la fase 5.
- **Documentos de demostración:** `npm run demo:docs` los genera desde `scripts/demo-docs-content.mjs` y `npm run demo:verify` comprueba conteo, páginas, 150–400 palabras por página y contenido clave. Los dos archivos inválidos están en `data/demo/documentos_invalidos/` para que `data/demo/documentos/` tenga exactamente 25.

### Búsqueda de calentamiento (2026-12-01)

Cuando `processNextPendingDocument` ya no encuentra pendientes (`done: true`), hace una búsqueda de calentamiento (`features/documentos/warmup.ts`): toma el vector de un fragmento existente y llama a `match_document_chunks_timed` sin filtro de obra, con la sesión del usuario. No se registra en `ai_usage_logs` y nunca hace fallar el procesamiento.

Motivo: la primera búsqueda sobre fragmentos recién creados midió 86, 106 y 501 ms en demos (meta del Hito 2: < 200 ms). Con el calentamiento, la primera pregunta de la demo midió 12, 52 y 24 ms en tres corridas seguidas.

**Pendiente:** en una de esas tres corridas, otra búsqueda de la demo midió 343 ms unos 90 s después de terminar el procesamiento, sin mantenimiento automático de PostgreSQL en curso. La causa no está confirmada (hipótesis: CPU compartida del plan gratuito de Supabase después de la carga del procesamiento). Ver `CHECKLIST_DEMO.md` §4.1.

## 4. Errores y mensajes

| Caso | Estado | Mensaje |
|---|---|---|
| Ollama apagado | sigue `pendiente` | No se pudo conectar con Ollama en localhost:11434. Ejecuta "ollama serve". |
| Modelo no descargado | sigue `pendiente` | Falta el modelo qwen3-embedding:0.6b. Ejecuta "ollama pull qwen3-embedding:0.6b". |
| PDF escaneado | `error` | El PDF no contiene texto seleccionable. |
| PDF dañado | `error` | No se pudo leer el PDF: el archivo está dañado. |
| Dimensión incorrecta | `error` | El modelo de embeddings devolvió N dimensiones; se esperaban 1024. |

## 5. Criterios de aceptación
- [ ] Con los 25 documentos del dataset, "Procesar" deja **25 listos y 0 con error**.
- [ ] Cada documento tiene `chunk_count ≥ 1` y la suma de fragmentos aparece en los totales.
- [ ] Todo fragmento de `ObraB_Reporte_Sem12.pdf` tiene `page_number` entre 1 y 3.
- [ ] Con Ollama apagado, el botón queda deshabilitado y la acción devuelve el mensaje de §4.
- [ ] Un PDF sin texto termina en `error` y no detiene el resto.
- [ ] "Reintentar" en un documento con error lo vuelve a procesar.
- [ ] Procesar dos veces el mismo documento no duplica fragmentos.

## 6. Pruebas unitarias
- `chunkPages`: página corta (1 fragmento); página de 1,800 caracteres (4–5 fragmentos con traslape de ~80); nunca corta palabras; nunca mezcla páginas; índices consecutivos.
- `extractText` con un TXT con `\f` (2 páginas) y con un PDF de prueba de 2 páginas en `tests/fixtures/`.
- `embedTexts` con `fetch` simulado: lotes de 16; error de dimensión.
