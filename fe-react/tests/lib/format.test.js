import { describe, expect, it } from 'vitest'
import { formatDateOnly, formatPriceDifference, formatRupiah, getSafeApiError } from '../../src/lib/format'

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

describe('rupiah helpers', () => {
  it('formats with Indonesian thousand separators', () => {
    expect(formatRupiah(1500000)).toBe('Rp1.500.000')
  })

  it('marks increases, decreases, equal prices, and unknown prices', () => {
    expect(formatPriceDifference(200000)).toBe('+Rp200.000')
    expect(formatPriceDifference(-150000)).toBe('−Rp150.000')
    expect(formatPriceDifference(0)).toBe('Tarif sama')
    expect(formatPriceDifference(null)).toBeNull()
  })
})
