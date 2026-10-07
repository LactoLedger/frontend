import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { MAX_SEARCH_RESULTS, searchFarmers } from './searchFarmers'

const digitChar = fc.constantFrom(...'0123456789')
const mobile = fc.string({ unit: fc.oneof(digitChar, fc.constantFrom('+', ' ', '-')), minLength: 1, maxLength: 14 })
const farmers = fc.array(fc.record({ mobileNumber: mobile, registrationComplete: fc.boolean() }), {
  maxLength: 60,
})
const queries = fc.string({ unit: fc.oneof(digitChar, fc.constantFrom('-', ' ', 'x')), maxLength: 6 })
const digitsOf = (s: string) => s.replace(/\D/g, '')

describe('searchFarmers (REQ-FUNC-FARMCC.2)', () => {
  it('returns a subset whose members contain the query digits', () => {
    fc.assert(
      fc.property(farmers, queries, (list, query) => {
        const result = searchFarmers(list, query)
        for (const farmer of result) {
          expect(list).toContain(farmer)
          expect(digitsOf(farmer.mobileNumber)).toContain(digitsOf(query))
        }
      }),
    )
  })

  it('returns nothing for an empty or digit-free query', () => {
    fc.assert(
      fc.property(farmers, (list) => {
        expect(searchFarmers(list, '')).toEqual([])
      }),
    )
    expect(searchFarmers([{ mobileNumber: '0771234000', registrationComplete: true }], 'ab-')).toEqual([])
  })

  it('orders consent-complete Farmers first, then by mobile number, capped at 20', () => {
    fc.assert(
      fc.property(farmers, queries, (list, query) => {
        const result = searchFarmers(list, query)
        expect(result.length).toBeLessThanOrEqual(MAX_SEARCH_RESULTS)
        for (let i = 1; i < result.length; i++) {
          const prev = result[i - 1]
          const next = result[i]
          if (prev.registrationComplete === next.registrationComplete) {
            expect(prev.mobileNumber <= next.mobileNumber).toBe(true)
          } else {
            expect(prev.registrationComplete).toBe(true)
          }
        }
      }),
    )
  })

  it('ignores non-digit characters in the query', () => {
    fc.assert(
      fc.property(farmers, queries, (list, query) => {
        expect(searchFarmers(list, query)).toEqual(searchFarmers(list, digitsOf(query)))
      }),
    )
  })

  it('finds a Farmer by the last four digits', () => {
    const list = [
      { mobileNumber: '0771234007', registrationComplete: true },
      { mobileNumber: '0712345195', registrationComplete: true },
    ]
    expect(searchFarmers(list, '4007')).toEqual([list[0]])
  })
})
