import * as fc from 'fast-check'
import { describe, expect, it, vi } from 'vitest'
import { generateIdempotencyKey, uuidV4FromBytes } from './uuid'

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('idempotency key (decision D1)', () => {
  it('fallback output is a UUID v4 for any random bytes', () => {
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 16, maxLength: 16 }), (bytes) => {
        expect(uuidV4FromBytes(bytes)).toMatch(V4)
      }),
    )
  })

  it('rejects the wrong number of bytes', () => {
    expect(() => uuidV4FromBytes(new Uint8Array(15))).toThrow()
  })

  it('uses crypto.randomUUID when present and the getRandomValues fallback otherwise', () => {
    expect(generateIdempotencyKey()).toMatch(V4)
    const original = crypto.randomUUID
    const realCrypto = globalThis.crypto
    vi.stubGlobal('crypto', {
      getRandomValues: (array: Uint8Array<ArrayBuffer>) => realCrypto.getRandomValues(array),
    })
    try {
      expect(generateIdempotencyKey()).toMatch(V4)
    } finally {
      vi.unstubAllGlobals()
      expect(crypto.randomUUID).toBe(original)
    }
  })
})
