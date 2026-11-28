import { describe, expect, it } from 'vitest'
import { generateTempPassword, passwordProblems } from '@/features/equipo/password'
import { newUserSchema, passwordChangeSchema, roleSchema } from '@/features/equipo/schemas'
import { CAPABILITY_CATALOG, menuFor, normalizeCapabilities } from '@/lib/auth/capabilities'

describe('generateTempPassword', () => {
  it('12 caracteres con mayúscula, minúscula, número y símbolo; sin 0, O, 1, l, I', () => {
    for (let i = 0; i < 200; i++) {
      const p = generateTempPassword()
      expect(p).toHaveLength(12)
      expect(p).toMatch(/[A-Z]/)
      expect(p).toMatch(/[a-z]/)
      expect(p).toMatch(/[2-9]/)
      expect(p).toMatch(/[#$%&*+=?@!]/)
      expect(p).not.toMatch(/[0O1lI]/)
    }
  })
  it('determinista con un rng fijo y distinta en cada llamada real', () => {
    expect(generateTempPassword(() => 0)).toBe(generateTempPassword(() => 0))
    expect(new Set(Array.from({ length: 50 }, () => generateTempPassword())).size).toBe(50)
  })
})

describe('política de contraseña', () => {
  it('passwordProblems', () => {
    expect(passwordProblems('Corta1')).toEqual(['al menos 10 caracteres'])
    expect(passwordProblems('sinmayusculas1')).toEqual(['una mayúscula'])
    expect(passwordProblems('Duspine2027!')).toEqual([])
  })
  it('passwordChangeSchema: confirmación y distinta de la actual', () => {
    expect(passwordChangeSchema.safeParse({ current: 'X', next: 'Duspine2027!', confirm: 'Duspine2027?' }).error!.issues[0].message).toBe('Las contraseñas no coinciden')
    expect(passwordChangeSchema.safeParse({ current: 'Duspine2027!', next: 'Duspine2027!', confirm: 'Duspine2027!' }).success).toBe(false)
    expect(passwordChangeSchema.safeParse({ current: 'temp', next: 'Duspine2027!', confirm: 'Duspine2027!' }).success).toBe(true)
  })
})

describe('menuFor', () => {
  const titles = (caps: string[]) => menuFor(caps).map((i) => i.title)
  it('cabo, residente y gerente', () => {
    expect(titles(['obras.ver', 'asistente.usar', 'incidencias.registrar', 'incidencias.comentar'])).toEqual(['Tablero', 'Obras', 'Incidencias', 'Asistente IA'])
    expect(titles(CAPABILITY_CATALOG.map((c) => c.key))).toEqual([
      'Tablero', 'Obras', 'Incidencias', 'Avance', 'Carga de datos', 'Documentos', 'Asistente IA', 'Métricas', 'Equipo', 'Configuración',
    ])
  })
  it('Configuración con roles.gestionar o config.editar', () => {
    expect(titles(['config.editar'])).toEqual(['Configuración'])
    expect(titles(['roles.gestionar'])).toEqual(['Configuración'])
  })
  it('rol personalizado "Supervisor": incidencias sin costos ni métricas', () => {
    expect(titles(['obras.ver', 'incidencias.gestionar', 'incidencias.comentar'])).toEqual(['Tablero', 'Obras', 'Incidencias'])
  })
})

describe('esquemas de equipo y roles', () => {
  it('normalizeCapabilities descarta desconocidas y ordena como el catálogo', () => {
    expect(normalizeCapabilities(['metricas.ver', 'inventada', 'obras.ver'])).toEqual(['obras.ver', 'metricas.ver'])
  })
  it('roleSchema', () => {
    expect(roleSchema.parse({ displayName: 'Supervisor', key: 'Supervisor_1', capabilities: ['x', 'obras.ver'] })).toEqual({
      displayName: 'Supervisor', key: 'supervisor_1', capabilities: ['obras.ver'],
    })
    expect(roleSchema.safeParse({ displayName: 'Sup', key: '1sup', capabilities: ['obras.ver'] }).success).toBe(false)
    expect(roleSchema.safeParse({ displayName: 'Sup', key: 'sup', capabilities: ['nada'] }).error!.issues[0].message).toBe('Elige al menos un permiso')
  })
  it('newUserSchema normaliza el correo', () => {
    expect(newUserSchema.parse({ fullName: 'Pedro Díaz', email: ' Pedro@Duspine.TEST ', roleId: '00000000-0000-0000-0000-0000000000a3' })).toMatchObject({
      email: 'pedro@duspine.test', projectIds: [],
    })
  })
})
