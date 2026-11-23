# M9 – Evidencia con fotos

**Requisitos:** RF-M9-01 a RF-M9-08 · **Se usa en:** M8 (fotos del problema y de la solución) y M10 (fotos de avance) · **Permisos:** los de cada módulo · **Fase:** 13 · **SQL:** `04b` §2.7, §2.8 y Storage en §3

## 1. Objetivo
Adjuntar fotos como evidencia a incidencias y capturas de avance, guardadas en un bucket privado, sin video ni monitoreo y cuidando la privacidad de las personas.

## 2. Reglas
| Regla | Valor |
|---|---|
| Bucket | `evidencias`, **privado** |
| Formatos | JPG, PNG, WEBP (se convierten a JPG al comprimir) |
| Tamaño | ≤ 5 MB por archivo **después** de comprimir; el original puede ser mayor (hasta 25 MB) |
| Compresión en el navegador | Lado mayor a 1600 px, JPG calidad 0.8, con `<canvas>` (sin librerías) |
| Metadatos | Se eliminan al recodificar en canvas (incluye ubicación GPS del EXIF) |
| Máximos | Incidencia: 5 de problema + 5 de solución. Avance: de 1 a 5 por captura |
| Rutas | `{org}/{obra}/incidencias/{incidencia}/{uuid}.jpg` · `{org}/{obra}/avance/{semana}/{captura}/{uuid}.jpg` |
| Ver | URL firmada de 10 minutos (`createSignedUrls`), nunca URL pública |
| Video, audio, ráfagas, cámara en vivo | **No** (exclusión de alcance) |
| Aviso de privacidad | Siempre visible junto al botón de subir: **"No fotografíes rostros ni personas."** |

- La foto se toma con la cámara del celular mediante `<input type="file" accept="image/*" capture="environment">` o se elige de la galería. No hay vista de cámara en vivo.
- Orden de subida: comprimir → subir a Storage → registrar la fila. Si el registro falla, se borra el objeto subido (sin huérfanos).
- Borrar foto: quien la subió mientras la incidencia esté Abierta, o quien gestiona. Las fotos de avance solo las borra quien tiene `datos.eliminar`.

## 3. Interfaz

### 3.1 Componente `PhotoPicker`
```text
Fotos del problema (2 de 5)
⚠ No fotografíes rostros ni personas.
[📷 Tomar o elegir foto]
┌────┐ ┌────┐
│ m1 │ │ m2 │   ← miniaturas 96×96 con botón ✕ y barra de progreso al subir
└────┘ └────┘
```
- Estados: comprimiendo… → subiendo 0–100 % → listo / error con "Reintentar".
- Mensajes: "La foto supera 5 MB aun comprimida", "Formato no permitido. Usa JPG, PNG o WEBP", "Máximo 5 fotos".
- Accesible: botón con etiqueta, miniaturas con `alt` "Foto 1 del problema".

### 3.2 Visor
- Clic en una miniatura abre un diálogo con la imagen a tamaño completo, flechas para la siguiente y el pie "Subió: Juan Pérez · 23/11/2026 10:05".

## 4. Funciones

### `features/evidencias/compress.ts` (navegador; lógica de medidas pura)
```ts
export function targetSize(w: number, h: number, max = 1600): { width: number; height: number }   // pura
export async function compressImage(file: File, opts?: { max?: number; quality?: number }): Promise<{ blob: Blob; width: number; height: number }>
```

### `features/evidencias/paths.ts` (pura)
```ts
export function incidentPhotoPath(org: string, project: string, incident: string, id: string): string
export function progressPhotoPath(org: string, project: string, week: number, capture: string, id: string): string
export function validateImage(meta: { type: string; size: number }): { ok: true } | { ok: false; error: string }
```

### `features/evidencias/actions.ts`
```ts
export async function registerIncidentPhoto(input: { incidentId: string; kind: 'problema' | 'solucion'; path: string; mime: string; size: number; width: number; height: number }): Promise<Result<{ id: string }>>
export async function deleteIncidentPhoto(id: string): Promise<Result>
export async function signedPhotoUrls(paths: string[]): Promise<Record<string, string>>   // 600 s
```
- La subida al bucket la hace el **cliente del navegador** (`lib/supabase/client.ts`) con la sesión del usuario; la RLS de `storage.objects` valida carpeta y permiso. El servidor solo registra la fila y firma URLs.

### Reutilización (ver `03_REFACTORIZACION.md` §7)
`actions/storage.ts` → `features/evidencias/actions.ts` (sin `photo_type` GENERAL, con rutas nuevas); `camera-capture.tsx` → **no** se reutiliza (era cámara en vivo); `lib/offline-storage.ts` → solo `compressImage` se adapta a `compress.ts`.

## 5. Criterios de aceptación
- [ ] El aviso "No fotografíes rostros ni personas." está visible en cada lugar donde se suben fotos (registrar incidencia, solución, avance).
- [ ] Una foto de 8 MB del celular se sube como JPG ≤ 5 MB con lado mayor 1600 px.
- [ ] La foto subida no conserva datos EXIF de ubicación (verificado descargándola).
- [ ] El objeto no es accesible sin sesión: la URL sin firmar devuelve error; la firmada caduca a los 10 minutos.
- [ ] Un usuario de otra organización no puede leer ni subir en la carpeta de la organización demo.
- [ ] La sexta foto del mismo tipo se rechaza con "Máximo 5 fotos".
- [ ] Un `.gif` o un video se rechaza con el motivo.
- [ ] Si falla el registro de la fila, el objeto subido se borra.
- [ ] "Reiniciar datos de demostración" deja vacía la carpeta `evidencias/{org}/`.

## 6. Pruebas
| Tipo | Caso |
|---|---|
| Unitaria | `targetSize`: 4000×3000 → 1600×1200; 800×600 sin cambio; vertical 3000×4000 → 1200×1600 |
| Unitaria | `validateImage`: tipos permitidos, 0 bytes, > 25 MB original |
| Unitaria | rutas con UUID y semana correctas |
| DB | Políticas de Storage: otra organización, cabo subiendo en `avance/`, carpeta equivocada |
| E2E | Subir 2 fotos de `tests/fixtures/foto_obra.jpg` (imagen sintética sin personas) y verlas en el detalle |
