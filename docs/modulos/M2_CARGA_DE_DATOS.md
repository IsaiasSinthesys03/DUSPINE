# M2 – Carga de datos (Hito 1)

**Requisitos:** RF-M2-01 a RF-M2-12 · **Ruta:** `/dashboard/carga` · **Permiso:** `datos.cargar`

## 1. Objetivo
Cargar el programa de obra (CSV), las incidencias (CSV) y los documentos (PDF/TXT), validarlos fila por fila y mostrar el resultado en números. Es la mitad del Hito 1 (la otra mitad es procesar los documentos, M3).

## 2. Interfaz

Página con encabezado "Carga de datos" y cuatro bloques:

```text
┌─ Resumen del Hito 1 ───────────────────────────────────────────────┐
│ Semanas de programa: 36/36 · Incidencias: 50/50 ·                  │
│ Documentos: 25 cargados (25 listos) · Errores: 0        [✔ Cumple] │
└────────────────────────────────────────────────────────────────────┘
┌─ 1. Programa de obra (CSV) ─┐ ┌─ 2. Incidencias (CSV) ─┐ ┌─ 3. Documentos ─┐
│ [Arrastra o elige archivo]  │ │ [Arrastra o elige]     │ │ [Varios .pdf/.txt]│
│ Vista previa · Errores      │ │ Vista previa · Errores │ │ Lista + obra    │
│ [Cargar 36 filas]           │ │ [Cargar 50 filas]      │ │ [Subir 25]      │
└─────────────────────────────┘ └────────────────────────┘ └─────────────────┘
┌─ Historial de cargas ──────────────────────────────────────────────┐
│ Fecha · Tipo · Archivo · Cargadas/Total · Errores · Usuario        │
└────────────────────────────────────────────────────────────────────┘
```

### 2.1 Resumen del Hito 1 (RF-M2-11)
- Lee: `count` de `project_schedule`, `count` de `incidents`, `count` de `documents` y de `documents` con `status='listo'`, y la suma de `error_rows` del **último** lote de cada tipo.
- Metas configurables en `features/carga/config.ts`: `META_SEMANAS = 36`, `META_INCIDENCIAS = 50`, `META_DOCUMENTOS = 25`.
- Insignia **"✔ Cumple"** (verde) si las tres cuentas son iguales a la meta, los 25 documentos están `listo` y los errores son 0; si no, **"Pendiente"** (gris) con lo que falta ("Faltan 3 documentos por procesar").

### 2.2 Bloques de CSV (1 y 2)
1. Zona para soltar el archivo (`.csv`, máx. 2 MB). Se lee con `file.text()` en el cliente.
2. Se llama `previewCsv(kind, text)` y se muestra:
   - "36 filas detectadas · 36 válidas · 0 con error";
   - tabla con las primeras 10 filas;
   - si hay errores: tabla "Fila · Columna · Motivo" (todas las filas con error).
3. Botón "Cargar N filas válidas" (deshabilitado si N = 0). Llama `importCsv(kind, text, fileName)`.
4. Resultado con `sonner`: "Se cargaron 36 de 36 filas · 0 errores".
5. Botón "Descargar plantilla" que baja un CSV con el encabezado correcto y una fila de ejemplo.

### 2.3 Bloque de documentos (3)
1. Selector múltiple (`.pdf`, `.txt`; máx. 10 MB por archivo; máx. 30 archivos por vez).
2. Lista previa: nombre, tamaño, obra detectada (por prefijo `ObraA_`, `ObraB_`, `ObraC_`) y un `select` para corregir la obra. Los archivos con formato no permitido aparecen en rojo con el motivo y no se suben.
3. Botón "Subir N documentos" → `uploadDocuments(formData)`.
4. Resultado: "Se subieron 25 de 25 documentos. Ve a Documentos para procesarlos." con enlace.

### 2.4 Historial
Tabla de `import_batches` (los 20 más recientes): fecha (formato `dd/MM/yyyy HH:mm`), tipo, archivo, "36/36", errores (botón que abre un diálogo con el detalle) y usuario.

### 2.5 Reiniciar datos (RF-M2-12, solo `datos.eliminar`)
Botón secundario rojo "Reiniciar datos de demostración" → diálogo de confirmación que exige escribir `REINICIAR`. Borra `project_schedule`, `incidents`, `documents` (en cascada `document_chunks`), objetos del bucket de la organización, `import_batches` y `ai_usage_logs`. No borra obras, usuarios ni roles. Como `ai_usage_logs` y Storage no tienen política de borrado para usuarios, esta acción usa el cliente admin **solo después** de `requirePermission('datos.eliminar')` y filtra siempre por `organization_id` del usuario.

## 3. Reglas de validación

### 3.1 Comunes a los CSV
- Codificación UTF-8 (se quita el BOM si existe). Separador coma. Primera fila = encabezado.
- El encabezado debe tener **exactamente** las columnas esperadas (en cualquier orden, sin distinguir mayúsculas). Si falta o sobra una columna → error de archivo: "Faltan las columnas: avance_real" y no se procesa ninguna fila.
- Se ignoran filas totalmente vacías.
- Los espacios al inicio y final de cada celda se recortan.
- Máximo 1000 filas por archivo.
- El número de fila que se reporta es el de la hoja (encabezado = fila 1, primer dato = fila 2).

### 3.2 `programa_obra.csv`
| Columna | Regla | Mensaje |
|---|---|---|
| obra | debe existir en `projects.code` de la organización | "La obra D no existe" |
| semana | entero 1–52 | "La semana debe ser un entero entre 1 y 52" |
| fecha_inicio | fecha válida `AAAA-MM-DD` | "Fecha inválida, usa AAAA-MM-DD" |
| avance_planeado | número 0–100 (acepta punto decimal) | "Debe estar entre 0 y 100" |
| avance_real | vacío o número 0–100 | "Debe estar entre 0 y 100" |
| (fila) | (obra, semana) no repetida en el mismo archivo | "Semana repetida para la obra A" |
| (archivo) | por obra, el avance planeado no decrece | "El avance planeado de la obra B baja en la semana 7" (error en esa fila) |

Guardado: `upsert` en `project_schedule` con `onConflict: 'project_id,week'` y `actual_source = 'csv'`.

**Semanas capturadas en el panel (desde la Fase 10, M10):** antes de guardar se leen las semanas con `actual_source = 'panel'` de las obras del archivo. En esas semanas el CSV **no** sobrescribe `actual_progress` (se envía el valor que ya tienen) y **sí** actualiza `planned_progress` y `week_start`. El trigger `guard_schedule_update` (`04b` §2.8) lo garantiza aunque la acción fallara. La lógica es pura:
```ts
// features/carga/preserve-captured.ts
export function preserveCaptured(
  rows: ScheduleInsert[],
  captured: { projectId: string; week: number; actual: number }[]
): { rows: ScheduleInsert[]; preserved: number }
```
El resultado agrega " · Se conservaron X semanas capturadas en el panel" (en singular: " · Se conservó 1 semana capturada en el panel") **solo si X > 0**: "Se cargaron 36 de 36 filas · 0 errores · Se conservaron 2 semanas capturadas en el panel". Después de un reinicio X = 0 y el texto del Hito 1 no cambia.

### 3.3 `incidencias.csv`
| Columna | Regla | Mensaje |
|---|---|---|
| obra | existe | "La obra D no existe" |
| fecha | fecha válida | "Fecha inválida, usa AAAA-MM-DD" |
| tipo | uno de los 6 tipos | "Tipo no válido. Usa: MATERIAL, CLIMA, SEGURIDAD, CALIDAD, PROYECTO o MANO_DE_OBRA" |
| prioridad | `NORMAL` \| `CRITICAL` | "Prioridad no válida" |
| estado | `OPEN` \| `IN_REVIEW` \| `CLOSED` | "Estado no válido" |
| titulo | 3–120 caracteres | "El título debe tener entre 3 y 120 caracteres" |
| descripcion | ≤ 1000 caracteres | "La descripción supera 1000 caracteres" |
| costo_estimado | número ≥ 0 (sin `$` ni comas) | "El costo debe ser un número mayor o igual a 0" |

Guardado: `upsert` con `onConflict: 'project_id,occurred_on,title'`. El `folio` se asigna por obra en orden de fecha: el siguiente número después del máximo existente de esa obra (las filas que ya existían conservan su folio).

## 4. Funciones

### `features/carga/schemas.ts`
Esquemas zod `scheduleRowSchema` e `incidentRowSchema` que reciben strings y devuelven tipos limpios (`week: number`, `plannedProgress: number`, `actualProgress: number | null`, etc.), usando `z.coerce` con mensajes en español.

### `features/carga/parse-csv.ts` (pura, sin acceso a base)
```ts
type CsvKind = 'programa' | 'incidencias'
type RowError = { fila: number; columna: string; motivo: string }
type ParseResult<T> = { total: number; validas: T[]; errores: RowError[]; errorArchivo?: string }

export function parseScheduleCsv(text: string, validCodes: string[]): ParseResult<ScheduleRow>
export function parseIncidentsCsv(text: string, validCodes: string[]): ParseResult<IncidentRow>
```
- Usa `Papa.parse(text, { header: true, skipEmptyLines: 'greedy', transformHeader: h => h.trim().toLowerCase() })`.
- `validCodes` llega desde fuera (así la función sigue siendo pura y testeable).

### `features/carga/actions.ts` (Server Actions, `'use server'`)
```ts
previewCsv(kind: CsvKind, text: string): Promise<ParseResult<unknown> & { muestra: unknown[] }>
importCsv(kind: CsvKind, text: string, fileName: string): Promise<{ ok: true; total: number; cargadas: number; errores: RowError[] } | { ok: false; error: string }>
uploadDocuments(formData: FormData): Promise<{ ok: true; subidos: number; rechazados: { archivo: string; motivo: string }[] } | { ok: false; error: string }>
getHitoUnoSummary(): Promise<HitoUnoSummary>
listImportBatches(): Promise<ImportBatch[]>
resetDemoData(confirmacion: string): Promise<{ ok: boolean; error?: string }>
```
Pasos de `importCsv`:
1. `requirePermission('datos.cargar')`.
2. Leer códigos de obra de la organización.
3. Parsear y validar (otra vez; no se confía en la vista previa).
4. Mapear código → `project_id`.
5. `upsert` en lotes de 100.
6. Insertar `import_batches` con totales y errores.
7. `revalidatePath('/dashboard')`, `revalidatePath('/dashboard/carga')`.

Pasos de `uploadDocuments`:
1. Permiso.
2. Por archivo: validar extensión y tipo MIME (`application/pdf`, `text/plain`), tamaño ≤ 10 MB y nombre ≤ 120 caracteres; normalizar el nombre (sin espacios dobles; conservar acentos).
3. Obra: el campo `obra_<índice>` del formData si viene; si no, el prefijo `ObraX_`; si no hay ninguna → rechazado: "Elige la obra del documento".
4. Si ya existe un documento con ese `file_name` → se **reemplaza**: se borran el objeto anterior y la fila (sus fragmentos se borran en cascada) y se sube de nuevo con `status='pendiente'`.
5. Subir a Storage en `{organization_id}/{code}/{file_name}` con `upsert: true`.
6. Insertar en `documents` con `status='pendiente'`.
7. Registrar un `import_batches` de tipo `documentos`.

### Notas de implementación (fase 4)
- **Ruta en Storage sin acentos:** Supabase Storage rechaza llaves con acentos ("Invalid key"). `documents.file_name` conserva el nombre original; `storage_path` usa una versión ASCII (`ObraA_Minuta Comité.txt` → `{org}/A/ObraA_Minuta_Comite.txt`). Los 25 documentos del dataset ya son ASCII.
- **Reemplazo de documentos:** borrar el objeto y la fila anteriores requiere `datos.eliminar` por RLS, que el residente no tiene. Por eso el reemplazo usa el cliente admin **después** de `requirePermission('datos.cargar')` y filtrando por `organization_id`.
- **Incidencia repetida en el archivo:** (obra, fecha, título) es la llave única de `incidents`; si se repite dentro del mismo archivo, la segunda fila es error "Incidencia repetida para la obra A en la misma fecha" (de lo contrario el `upsert` del lote fallaría completo).
- **Número de fila:** el CSV se lee como arreglos (no con `header: true`) para conservar el número de fila de la hoja aunque haya filas vacías intermedias.
- **Tamaño de la Server Action:** `next.config.ts` sube el límite a 50 MB y el cliente envía los documentos en lotes de ≤ 40 MB.

## 5. Criterios de aceptación
- [ ] `programa_obra.csv` → "Se cargaron 36 de 36 filas · 0 errores".
- [ ] `incidencias.csv` → "Se cargaron 50 de 50 filas · 0 errores".
- [ ] Con 2 semanas de B capturadas en el panel, recargar `programa_obra.csv` deja esas 2 semanas con su avance del panel, actualiza el planeado de todas y muestra "Se cargaron 36 de 36 filas · 0 errores · Se conservaron 2 semanas capturadas en el panel" (prueba de `test:db` sobre la obra temporal y unitaria de `preserveCaptured`).
- [ ] `programa_obra_con_errores.csv` → 32 de 36 y una tabla con las 4 filas, columnas y motivos correctos.
- [ ] `incidencias_con_errores.csv` → 47 de 50 y 3 errores.
- [ ] Cargar dos veces `programa_obra.csv` deja 36 filas (no 72).
- [ ] Cargar dos veces `incidencias.csv` deja 50 filas.
- [ ] Los 25 documentos se suben con su obra correcta; el `.dwg` se rechaza con su motivo.
- [ ] Con todo cargado y procesado, el resumen muestra "✔ Cumple".
- [ ] `cabo@duspine.test` no puede ejecutar `importCsv` (respuesta `ok: false` con el mensaje de permiso).
- [ ] La carga de cada CSV de 50 filas tarda < 3 s.

## 6. Pruebas unitarias (Vitest)
- `parseScheduleCsv`: archivo correcto (36 válidas); cada tipo de error de §3.2; BOM; encabezados en mayúsculas; columnas faltantes; filas vacías; avance planeado decreciente.
- `parseIncidentsCsv`: archivo correcto; cada error de §3.3; descripción con comas entre comillas; costo `"1,500"` (error) y `1500.50` (válido).
