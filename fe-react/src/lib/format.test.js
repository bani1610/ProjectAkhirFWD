import { describe, expect, it } from 'vitest'
import { formatDateOnly, getSafeApiError } from './format'

describe('format helpers', () => {
  it('formats date-only values without shifting dates serialized at UTC midnight offsets', () => {
    expect(formatDateOnly('2026-11-09T17:00:00.000000Z')).toBe('9 November 2026')
    expect(formatDateOnly('2026-11-09')).toBe('9 November 2026')
  })

  it('uses a safe fallback for server errors but keeps actionable validation messages', () => {
    expect(getSafeApiError({ response: { status: 500, data: { message: 'SQLSTATE trace' } } }, 'Coba lagi'))
      .toBe('Coba lagi')
    expect(getSafeApiError({ response: { status: 422, data: { errors: { phone: ['Nomor HP tidak valid.'] } } } }, 'Coba lagi'))
      .toBe('Nomor HP tidak valid.')
  })
})
