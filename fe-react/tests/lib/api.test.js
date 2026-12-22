import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api, openFile } from '../../src/lib/api'

const blobOf = (body) => new Blob([typeof body === 'string' ? body : JSON.stringify(body)])

describe('openFile: galat dari berkas privat', () => {
  let get

  beforeEach(() => {
    get = vi.spyOn(api, 'get')
  })

  it('membacakan pesan JSON dari badan galat yang berbentuk Blob', async () => {
    get.mockRejectedValue({ response: { status: 409, data: blobOf({ message: 'Kuitansi hanya tersedia untuk pembayaran yang sudah diterima.' }) } })

    await expect(openFile('/tenant/payments/1/receipt', 'k.pdf')).rejects.toMatchObject({
      response: { status: 409, data: { message: 'Kuitansi hanya tersedia untuk pembayaran yang sudah diterima.' } },
    })
  })

  it('membiarkan badan galat yang bukan JSON', async () => {
    get.mockRejectedValue({ response: { status: 500, data: blobOf('<html>Server Error</html>') } })

    const error = await openFile('/tenant/payments/1/receipt', 'k.pdf').catch((e) => e)

    expect(error.response.status).toBe(500)
    expect(error.response.data).toBeInstanceOf(Blob)
  })

  it('melempar ulang galat jaringan tanpa respons', async () => {
    get.mockRejectedValue(new Error('Network Error'))

    await expect(openFile('/tenant/payments/1/receipt', 'k.pdf')).rejects.toThrow('Network Error')
  })
})
