import { describe, expect, it } from 'vitest'
import {
  detectProjectCode,
  documentStoragePath,
  normalizeFileName,
  storageSafeName,
  validateDocumentFile,
} from '@/features/carga/storage-path'

const limits = { maxBytes: 10 * 1024 * 1024, maxNameLength: 120 }

describe('validateDocumentFile', () => {
  it('acepta .pdf y .txt', () => {
    expect(validateDocumentFile('ObraB_Bitacora_Sem06.pdf', 'application/pdf', 1000, limits)).toEqual({
      ok: true,
      mimeType: 'application/pdf',
    })
    expect(validateDocumentFile('ObraB_Oficio.txt', '', 10, limits)).toEqual({ ok: true, mimeType: 'text/plain' })
  })

  it('rechaza .dwg con el motivo del dataset', () => {
    expect(validateDocumentFile('ObraB_Plano_Estructural.dwg', '', 10, limits)).toEqual({
      ok: false,
      motivo: 'Formato no permitido. Solo .pdf y .txt',
    })
  })

  it('rechaza extensión que no coincide con el tipo MIME', () => {
    expect(validateDocumentFile('ObraA_x.pdf', 'image/png', 10, limits).ok).toBe(false)
  })

  it('rechaza archivos de más de 10 MB y nombres de más de 120 caracteres', () => {
    expect(validateDocumentFile('a.pdf', 'application/pdf', limits.maxBytes + 1, limits)).toEqual({
      ok: false,
      motivo: 'El archivo supera 10 MB',
    })
    expect(validateDocumentFile(`${'a'.repeat(117)}.txt`, 'text/plain', 1, limits).ok).toBe(false)
  })
})

describe('obra y ruta en Storage', () => {
  it('detecta la obra por el prefijo ObraX_', () => {
    expect(detectProjectCode('ObraB_Bitacora_Sem06.pdf', ['A', 'B', 'C'])).toBe('B')
    expect(detectProjectCode('ObraZ_x.pdf', ['A', 'B', 'C'])).toBeNull()
    expect(detectProjectCode('Bitacora.pdf', ['A', 'B', 'C'])).toBeNull()
  })

  it('normaliza espacios dobles y conserva acentos en el nombre', () => {
    expect(normalizeFileName('  ObraA_Minuta  Comité.txt ')).toBe('ObraA_Minuta Comité.txt')
  })

  it('la ruta de Storage usa un nombre ASCII', () => {
    expect(storageSafeName('ObraA_Minuta Comité.txt')).toBe('ObraA_Minuta_Comite.txt')
    expect(documentStoragePath('org', 'A', 'ObraA_Año.pdf')).toBe('org/A/ObraA_Ano.pdf')
  })
})
