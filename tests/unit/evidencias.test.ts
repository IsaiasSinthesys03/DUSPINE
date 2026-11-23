import { describe, expect, it } from 'vitest'
import { targetSize } from '@/features/evidencias/compress'
import {
  incidentPhotoPath,
  isIncidentPhotoPath,
  progressPhotoPath,
  validateCompressed,
  validateImage,
} from '@/features/evidencias/paths'

const ORG = '00000000-0000-0000-0000-000000000001'
const P = '483f5ccd-35b0-4675-a355-107e028a9142'
const I = 'c37f3dcc-7603-4196-b6c6-d08a366d8e0c'
const ID = '11111111-2222-3333-4444-555555555555'

describe('targetSize', () => {
  it.each([
    [4000, 3000, 1600, 1200],
    [3000, 4000, 1200, 1600],
    [800, 600, 800, 600],
    [1600, 1600, 1600, 1600],
    [6000, 100, 1600, 27],
  ])('%ix%i → %ix%i', (w, h, ew, eh) => {
    expect(targetSize(w, h)).toEqual({ width: ew, height: eh })
  })
  it('medidas inválidas', () => {
    expect(() => targetSize(0, 10)).toThrow()
  })
})

describe('validateImage', () => {
  it.each([
    [{ type: 'image/jpeg', size: 8_000_000 }, true],
    [{ type: 'image/png', size: 1 }, true],
    [{ type: 'image/webp', size: 25 * 1024 * 1024 }, true],
    [{ type: 'image/gif', size: 1000 }, 'Formato no permitido. Usa JPG, PNG o WEBP'],
    [{ type: 'video/mp4', size: 1000 }, 'Formato no permitido. Usa JPG, PNG o WEBP'],
    [{ type: 'image/jpeg', size: 0 }, 'El archivo está vacío'],
    [{ type: 'image/jpeg', size: 25 * 1024 * 1024 + 1 }, 'La foto supera 25 MB'],
  ])('%o', (meta, expected) => {
    const r = validateImage(meta)
    expect(r.ok ? true : r.error).toBe(expected)
  })
  it('comprimida ≤ 5 MB', () => {
    expect(validateCompressed(5 * 1024 * 1024).ok).toBe(true)
    expect(validateCompressed(5 * 1024 * 1024 + 1)).toEqual({ ok: false, error: 'La foto supera 5 MB aun comprimida' })
  })
})

describe('rutas', () => {
  it('incidencia y avance', () => {
    expect(incidentPhotoPath(ORG, P, I, ID)).toBe(`${ORG}/${P}/incidencias/${I}/${ID}.jpg`)
    expect(progressPhotoPath(ORG, P, 13, I, ID)).toBe(`${ORG}/${P}/avance/13/${I}/${ID}.jpg`)
    expect(() => progressPhotoPath(ORG, P, 53, I, ID)).toThrow('Semana no válida')
    expect(() => incidentPhotoPath(ORG, '../x', I, ID)).toThrow('Identificador no válido')
  })
  it('isIncidentPhotoPath rechaza rutas de otra incidencia, obra u organización', () => {
    const ok = incidentPhotoPath(ORG, P, I, ID)
    expect(isIncidentPhotoPath(ok, ORG, P, I)).toBe(true)
    expect(isIncidentPhotoPath(ok, ORG, P, ID)).toBe(false)
    expect(isIncidentPhotoPath(`${ORG}/${P}/incidencias/${I}/../x.jpg`, ORG, P, I)).toBe(false)
    expect(isIncidentPhotoPath(ok.replace(ORG, ID), ORG, P, I)).toBe(false)
  })
})
