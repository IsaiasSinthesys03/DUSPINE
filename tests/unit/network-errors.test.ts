import { describe, expect, it } from 'vitest'
import { backoffMs, isNetworkError } from '@/lib/network-errors'

describe('isNetworkError', () => {
  it.each([
    [{ name: 'AuthRetryableFetchError', message: 'fetch failed', status: 0 }],
    [{ message: 'TypeError: fetch failed' }],
    [{ message: 'getaddrinfo ENOTFOUND aws-1-us-east-2.pooler.supabase.com' }],
    [{ code: 'ECONNRESET', message: 'socket hang up' }],
    [{ message: 'Failed to fetch' }],
  ])('%o es de red', (err) => expect(isNetworkError(err)).toBe(true))

  it.each([
    [null],
    [{ name: 'AuthSessionMissingError', message: 'Auth session missing!', status: 400 }],
    [{ name: 'AuthApiError', message: 'Invalid Refresh Token: Refresh Token Not Found', status: 400 }],
    [{ message: 'duplicate key value violates unique constraint' }],
  ])('%o no es de red (sí cierra sesión o es otro error)', (err) => expect(isNetworkError(err)).toBe(false))
})

describe('backoffMs', () => {
  it('2, 4, 8, 8 s', () => {
    expect([1, 2, 3, 4, 5].map(backoffMs)).toEqual([2000, 4000, 8000, 8000, 8000])
  })
})

describe('mensajes de sin conexión', async () => {
  const { clientActionError, dbErrorMessage, NO_DB_CONNECTION } = await import('@/lib/network-errors')
  it('dbErrorMessage', () => {
    expect(dbErrorMessage({ message: 'TypeError: fetch failed' }, 'No se pudo guardar')).toBe(NO_DB_CONNECTION)
    expect(dbErrorMessage({ message: 'duplicate key' }, 'No se pudo guardar')).toBe('No se pudo guardar: duplicate key')
  })
  it('clientActionError', () => {
    expect(clientActionError(new TypeError('Failed to fetch'))).toBe(NO_DB_CONNECTION)
    expect(clientActionError('x')).toBe(NO_DB_CONNECTION)
    expect(clientActionError(new Error('Algo raro'))).toBe('Ocurrió un error: Algo raro')
  })
  it('DbConnectionError usa el mensaje de conexión', async () => {
    const { DbConnectionError, PermissionError } = await import('@/lib/auth/capabilities')
    const e = new DbConnectionError()
    expect(e).toBeInstanceOf(PermissionError)
    expect(e.message).toBe(NO_DB_CONNECTION)
  })
})
