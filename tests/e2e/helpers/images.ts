import type { Page } from '@playwright/test'

// Imágenes sintéticas para las pruebas de fotos (sin personas). Se generan en el navegador con
// <canvas> y, en Node, se les inserta un bloque EXIF con coordenadas GPS para comprobar que el
// archivo guardado ya no las trae.

/** JPG de ancho×alto con un degradado y figuras (no personas). */
export async function syntheticJpeg(page: Page, width: number, height: number): Promise<Buffer> {
  const dataUrl = await page.evaluate(
    ([w, h]) => {
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      const g = c.getContext('2d')!
      const grad = g.createLinearGradient(0, 0, w, h)
      grad.addColorStop(0, '#8d6e63')
      grad.addColorStop(1, '#cfd8dc')
      g.fillStyle = grad
      g.fillRect(0, 0, w, h)
      g.fillStyle = '#455a64'
      for (let i = 0; i < 12; i++) g.fillRect((i * w) / 12, h * 0.6, w / 20, h * 0.4) // "columnas"
      return c.toDataURL('image/jpeg', 0.92)
    },
    [width, height]
  )
  return Buffer.from(dataUrl.split(',')[1], 'base64')
}

/** Inserta un APP1 EXIF con GPSLatitude/Longitude (Mérida) justo después del SOI. */
export function withGpsExif(jpeg: Buffer): Buffer {
  const be16 = (n: number) => [(n >> 8) & 255, n & 255]
  const be32 = (n: number) => [(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255]
  const rational = (num: number, den: number) => [...be32(num), ...be32(den)]
  // TIFF big-endian: cabecera (8) + IFD0 con 1 entrada (GPS IFD pointer) + GPS IFD con 4 entradas + datos
  const ifd0Offset = 8
  const ifd0Size = 2 + 12 + 4
  const gpsOffset = ifd0Offset + ifd0Size
  const gpsSize = 2 + 4 * 12 + 4
  const dataOffset = gpsOffset + gpsSize
  const lat = [...rational(20, 1), ...rational(58, 1), ...rational(1234, 100)] // 20° 58' 12.34" N
  const lon = [...rational(89, 1), ...rational(37, 1), ...rational(5678, 100)] // 89° 37' 56.78" W
  const tiff = [
    ...[0x4d, 0x4d, 0x00, 0x2a], ...be32(ifd0Offset),
    ...be16(1), ...be16(0x8825), ...be16(4), ...be32(1), ...be32(gpsOffset), ...be32(0),
    ...be16(4),
    ...be16(1), ...be16(2), ...be32(2), 0x4e, 0x00, 0x00, 0x00, // GPSLatitudeRef = "N"
    ...be16(2), ...be16(5), ...be32(3), ...be32(dataOffset), // GPSLatitude
    ...be16(3), ...be16(2), ...be32(2), 0x57, 0x00, 0x00, 0x00, // GPSLongitudeRef = "W"
    ...be16(4), ...be16(5), ...be32(3), ...be32(dataOffset + 24), // GPSLongitude
    ...be32(0),
    ...lat,
    ...lon,
  ]
  const payload = Buffer.from([...Buffer.from('Exif\0\0', 'binary'), ...tiff])
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, ...be16(payload.length + 2)]), payload])
  return Buffer.concat([jpeg.subarray(0, 2), app1, jpeg.subarray(2)])
}

/** ¿Trae metadatos EXIF? (segmento APP1 "Exif") */
export function hasExif(jpeg: Buffer): boolean {
  return jpeg.includes(Buffer.from('Exif\0\0', 'binary'))
}

/** Ancho y alto leídos del marcador SOF del JPG. */
export function jpegSize(jpeg: Buffer): { width: number; height: number } {
  let i = 2
  while (i < jpeg.length) {
    if (jpeg[i] !== 0xff) throw new Error('JPG no válido')
    const marker = jpeg[i + 1]
    const len = jpeg.readUInt16BE(i + 2)
    if (marker >= 0xc0 && marker <= 0xc3) return { height: jpeg.readUInt16BE(i + 5), width: jpeg.readUInt16BE(i + 7) }
    i += 2 + len
  }
  throw new Error('Sin marcador SOF')
}
