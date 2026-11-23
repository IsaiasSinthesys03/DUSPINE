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
