import { describe, expect, it } from 'vitest'
import { hasPermission, PermissionError, PERMISSION_DENIED_MESSAGE } from '@/lib/auth/capabilities'
import { loginSchema, safeRedirect } from '@/lib/auth/login-schema'

const cabo = { capabilities: ['obras.ver', 'asistente.usar'] }
const gerente = {
  capabilities: ['obras.ver', 'datos.cargar', 'datos.eliminar', 'documentos.procesar', 'asistente.usar', 'metricas.ver'],
}

describe('hasPermission', () => {
  it('devuelve true si el rol tiene el permiso', () => {
    expect(hasPermission(gerente, 'datos.cargar')).toBe(true)
    expect(hasPermission(cabo, 'asistente.usar')).toBe(true)
  })

  it('devuelve false si el rol no tiene el permiso', () => {
    expect(hasPermission(cabo, 'datos.cargar')).toBe(false)
    expect(hasPermission(cabo, 'metricas.ver')).toBe(false)
  })

  it('devuelve false sin usuario', () => {
    expect(hasPermission(null, 'obras.ver')).toBe(false)
  })
})

describe('PermissionError', () => {
  it('lleva el mensaje para la interfaz y el permiso que faltó', () => {
    const err = new PermissionError('datos.eliminar')
    expect(err).toBeInstanceOf(Error)
    expect(err.message).toBe(PERMISSION_DENIED_MESSAGE)
    expect(err.capability).toBe('datos.eliminar')
  })
})

describe('loginSchema', () => {
  it('acepta un correo válido y contraseña de 8 o más caracteres', () => {
    expect(loginSchema.safeParse({ email: 'gerente@duspine.test', password: 'Duspine2026!' }).success).toBe(true)
  })

  it('rechaza un correo inválido', () => {
    expect(loginSchema.safeParse({ email: 'gerente', password: 'Duspine2026!' }).success).toBe(false)
  })

  it('rechaza una contraseña de menos de 8 caracteres', () => {
    expect(loginSchema.safeParse({ email: 'gerente@duspine.test', password: '1234567' }).success).toBe(false)
  })

  it('rechaza campos vacíos o ausentes', () => {
    expect(loginSchema.safeParse({ email: '', password: '' }).success).toBe(false)
    expect(loginSchema.safeParse({ email: null, password: null }).success).toBe(false)
  })
})

describe('safeRedirect', () => {
  it('conserva rutas del panel', () => {
    expect(safeRedirect('/dashboard/carga')).toBe('/dashboard/carga')
    expect(safeRedirect('/dashboard')).toBe('/dashboard')
  })

  it('ignora rutas externas o fuera del panel', () => {
    expect(safeRedirect('https://otro.sitio')).toBe('/dashboard')
    expect(safeRedirect('//otro.sitio/dashboard')).toBe('/dashboard')
    expect(safeRedirect('/login')).toBe('/dashboard')
    expect(safeRedirect('/dashboardx')).toBe('/dashboard')
    expect(safeRedirect(null)).toBe('/dashboard')
  })
})
