// Compresión de fotos en el navegador (docs/modulos/M9_EVIDENCIA_FOTOS.md §2).
// Lado mayor a 1600 px y JPG calidad 0.8 con <canvas>, sin librerías. Al redibujar en el canvas
// se pierden todos los metadatos EXIF, incluida la ubicación GPS.

export const MAX_SIDE = 1600
export const JPEG_QUALITY = 0.8

/** Tamaño destino conservando la proporción (pura). */
export function targetSize(width: number, height: number, max = MAX_SIDE): { width: number; height: number } {
  if (width <= 0 || height <= 0) throw new Error('Medidas no válidas')
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** Solo en el navegador. `createImageBitmap` respeta la orientación EXIF antes de descartarla. */
export async function compressImage(
  file: Blob,
  opts: { max?: number; quality?: number } = {}
): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    const { width, height } = targetSize(bitmap.width, bitmap.height, opts.max ?? MAX_SIDE)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('El navegador no permite procesar la imagen')
    ctx.fillStyle = '#ffffff' // fondo blanco para PNG con transparencia
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(bitmap, 0, 0, width, height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', opts.quality ?? JPEG_QUALITY))
    if (!blob) throw new Error('No se pudo comprimir la foto')
    return { blob, width, height }
  } finally {
    bitmap.close()
  }
}
