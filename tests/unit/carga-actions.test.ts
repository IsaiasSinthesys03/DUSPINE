import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PermissionError, PERMISSION_DENIED_MESSAGE } from '@/lib/auth/capabilities'

// El cabo no tiene datos.cargar: requirePermission lanza PermissionError y la acción
// debe responder { ok: false, error } sin tocar la base.
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(() => { throw new Error('no debe usar la base') }) }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn(() => { throw new Error('no debe usar admin') }) }))
vi.mock('@/lib/auth/permissions', async () => {
  const caps = await import('@/lib/auth/capabilities')
  return {
    PermissionError: caps.PermissionError,
    requirePermission: vi.fn(async (cap: string) => {
      throw new caps.PermissionError(cap)
    }),
  }
})

const actions = await import('@/features/carga/actions')

describe('acciones de carga sin permiso (cabo)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('importCsv responde ok: false con el mensaje de permiso', async () => {
    const r = await actions.importCsv('programa', 'obra,semana\n', 'programa_obra.csv')
    expect(r).toEqual({ ok: false, error: PERMISSION_DENIED_MESSAGE })
  })

  it('uploadDocuments responde ok: false con el mensaje de permiso', async () => {
    const fd = new FormData()
    fd.append('archivos', new File(['hola'], 'ObraA_Nota.txt', { type: 'text/plain' }))
    expect(await actions.uploadDocuments(fd)).toEqual({ ok: false, error: PERMISSION_DENIED_MESSAGE })
  })

  it('resetDemoData responde ok: false con el mensaje de permiso', async () => {
    expect(await actions.resetDemoData('REINICIAR')).toEqual({ ok: false, error: PERMISSION_DENIED_MESSAGE })
  })

  it('PermissionError lleva el permiso que faltó', () => {
    expect(new PermissionError('datos.cargar').capability).toBe('datos.cargar')
  })
})
