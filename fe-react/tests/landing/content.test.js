import { describe, expect, it } from 'vitest'
import { applyKostInfo, CONTACT, toWaNumber, waLink } from '../../src/landing/content'

describe('kontak WhatsApp kost', () => {
  it('mengubah nomor 08 menjadi format wa.me 62', () => {
    expect(toWaNumber('0812-3456-7890')).toBe('6281234567890')
    expect(toWaNumber('+62 812 3456 7890')).toBe('6281234567890')
  })

  it('memakai nomor dari Pengaturan kost untuk tautan WhatsApp', () => {
    applyKostInfo({ kost_whatsapp: '081234567890', kost_address: 'Jl. Contoh 1' })

    expect(waLink('Halo')).toBe('https://wa.me/6281234567890?text=Halo')
    expect(CONTACT.whatsappLabel).toBe('081234567890')
    expect(CONTACT.address).toBe('Jl. Contoh 1')
  })
})
