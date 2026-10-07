import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { compareDecimal, parseDecimalString } from './decimal'

const digits = fc.string({ unit: fc.constantFrom(...'0123456789'), minLength: 1, maxLength: 30 })
const decimalStrings = fc.oneof(
  fc.constantFrom('100', '100.00', '100.01', '0', '0.00', '0.01', '00.10', '007'),
  fc.tuple(digits, fc.option(digits, { nil: undefined })).map(([i, f]) => (f ? `${i}.${f}` : i)),
)

// Independent oracle: scale both to a common number of places and compare as BigInt.
function oracle(a: string, b: string): -1 | 0 | 1 {
  const [ai, af = ''] = a.split('.')
  const [bi, bf = ''] = b.split('.')
  const places = Math.max(af.length, bf.length)
  const left = BigInt(ai + af.padEnd(places, '0'))
  const right = BigInt(bi + bf.padEnd(places, '0'))
  return left === right ? 0 : left < right ? -1 : 1
}

describe('decimal helpers (REQ-FUNC-PRICE.7)', () => {
  it('compareDecimal agrees with BigInt comparison', () => {
    fc.assert(
      fc.property(decimalStrings, decimalStrings, (a, b) => {
        expect(compareDecimal(a, b)).toBe(oracle(a, b))
      }),
      { numRuns: 1000 },
    )
  })

  it('handles the boundary values', () => {
    expect(compareDecimal('100', '100.00')).toBe(0)
    expect(compareDecimal('100.01', '100')).toBe(1)
    expect(compareDecimal('0.00', '0')).toBe(0)
    expect(compareDecimal('0.01', '0')).toBe(1)
  })

  it('accepts only plain digits with an optional dot fraction, after trimming', () => {
    expect(parseDecimalString(' 12.50 ')).toEqual({ integerDigits: '12', fractionDigits: '50' })
    expect(parseDecimalString('007')).toEqual({ integerDigits: '7', fractionDigits: '' })
    expect(parseDecimalString('0.5')).toEqual({ integerDigits: '0', fractionDigits: '5' })
    for (const bad of ['', '-1', '+1', '1e3', '1,5', '1.', '.5', '1 000', 'abc', '١٢']) {
      expect(parseDecimalString(bad)).toBeNull()
    }
  })
})
