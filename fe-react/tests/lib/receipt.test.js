import { describe, expect, it } from 'vitest'
import { receiptPayment } from '../../src/lib/receipt'

describe('receiptPayment', () => {
  it('memilih pelunasan, bukan kredit DP yang masuk lebih dulu', () => {
    const invoice = { payments: [
      { id: 1, method: 'rent_credit', status: 'approved' },
      { id: 2, method: 'gateway', status: 'rejected' },
      { id: 3, method: 'gateway', status: 'approved' },
    ] }
    expect(receiptPayment(invoice).id).toBe(3)
  })

  it('memakai kredit DP bila itu satu-satunya pembayaran diterima', () => {
    expect(receiptPayment({ payments: [{ id: 1, method: 'rent_credit', status: 'approved' }] }).id).toBe(1)
  })

  it('null bila belum ada pembayaran diterima', () => {
    expect(receiptPayment({ payments: [{ id: 1, method: 'gateway', status: 'pending' }] })).toBeNull()
    expect(receiptPayment({})).toBeNull()
  })
})
