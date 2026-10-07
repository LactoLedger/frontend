import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  toIntakeRequest,
  validateFat,
  validateFarmer,
  validateIntakeForm,
  validateLr,
  validateVolume,
} from './intakeValidation'

const textUnit = fc.constantFrom(...'0123456789', '.', '.', '-', ' ', ',', 'e', 'a')
const candidates = fc.oneof(
  fc.string({ unit: textUnit, maxLength: 16 }),
  fc.constantFrom('0', '0.00', '0.01', '100', '100.00', '100.01', '100.0000000000000001', '1.234', ' 5 '),
)

// Independent oracle built on regex + BigInt.
function oracle(text: string, maxInteger: number, inRange: (scaled: bigint) => boolean): boolean {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text.trim())
  if (!match) return false
  const integer = match[1].replace(/^0+/, '') || '0'
  const fraction = match[2] ?? ''
  if (fraction.length > 2 || integer.length > maxInteger) return false
  return inRange(BigInt(integer + fraction.padEnd(2, '0')))
}

describe('intake validation (REQ-FUNC-PRICE.7, REQ-NF-USAB-4.2)', () => {
  it('volume is valid iff pattern, more than 0 and at most 8+2 digits', () => {
    fc.assert(
      fc.property(candidates, (text) => {
        expect(validateVolume(text) === null).toBe(oracle(text, 8, (n) => n > 0n))
      }),
      { numRuns: 1000 },
    )
  })

  it('LR is valid iff pattern and at most 4+2 digits (never negative)', () => {
    fc.assert(
      fc.property(candidates, (text) => {
        expect(validateLr(text) === null).toBe(oracle(text, 4, () => true))
      }),
      { numRuns: 1000 },
    )
  })

  it('Fat % is valid iff pattern, 0 to 100 inclusive and at most 3+2 digits', () => {
    fc.assert(
      fc.property(candidates, (text) => {
        expect(validateFat(text) === null).toBe(oracle(text, 3, (n) => n <= 10000n))
      }),
      { numRuns: 1000 },
    )
  })

  it('applies the boundaries', () => {
    expect(validateVolume('0')).not.toBeNull()
    expect(validateVolume('0.00')).not.toBeNull()
    expect(validateVolume('0.01')).toBeNull()
    expect(validateFat('0')).toBeNull()
    expect(validateFat('100')).toBeNull()
    expect(validateFat('100.01')).not.toBeNull()
    expect(validateFat('100.0000000000000001')).not.toBeNull()
    expect(validateFat('1.234')).not.toBeNull()
    expect(validateLr('-1')).toBe('LR cannot be negative.')
    expect(validateFat('-1')).toBe('Fat % must be between 0 and 100.')
  })

  it('uses plain-language messages', () => {
    expect(validateVolume('')).toBe('Enter the milk volume in liters, more than 0.')
    expect(validateVolume('1.234')).toBe('Use a dot for decimals, up to 2 digits after the dot.')
    expect(validateVolume('1,5')).toMatch(/dot for decimals/)
  })

  it('requires a selected Farmer', () => {
    expect(validateFarmer(null)).not.toBeNull()
    expect(validateFarmer('abc')).toBeNull()
  })

  it('validateIntakeForm reports one error per invalid field', () => {
    const errors = validateIntakeForm({ farmer: null, volume: '', lr: '28', fat: '101' })
    expect(Object.keys(errors).sort()).toEqual(['farmer', 'fat', 'volume'])
  })

  it('toIntakeRequest builds exact numbers from validated strings', () => {
    const request = toIntakeRequest(
      { farmer: { farmerId: 'f-1', mobileNumber: '0771234000' }, volume: '12345678.90', lr: '1234.56', fat: '99.99' },
      'c-1',
    )
    expect(request).toEqual({
      farmerId: 'f-1',
      collectionCenterId: 'c-1',
      volumeLiters: 12345678.9,
      lr: 1234.56,
      fatPercent: 99.99,
    })
    expect(JSON.stringify(request)).toContain('"volumeLiters":12345678.9')
  })
})
