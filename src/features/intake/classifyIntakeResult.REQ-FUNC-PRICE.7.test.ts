import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { createApiError } from '../../api/errors'
import { classifyIntakeError } from './classifyIntakeResult'

const statuses = fc.integer({ min: 100, max: 599 })

describe('classifyIntakeError (REQ-FUNC-PRICE.7)', () => {
  it('is total: every status gets exactly one known class', () => {
    fc.assert(
      fc.property(statuses, fc.constantFrom('http', 'parse'), (status, kind) => {
        const result = classifyIntakeError(createApiError(kind, status))
        expect(['created-unreadable', 'rejected', 'unauthorized', 'retryable']).toContain(result.kind)
      }),
    )
  })

  it('never classifies an unreadable 2xx as retryable or rejected', () => {
    fc.assert(
      fc.property(fc.integer({ min: 200, max: 299 }), (status) => {
        expect(classifyIntakeError(createApiError('parse', status)).kind).toBe('created-unreadable')
      }),
    )
  })

  it('maps the contract statuses', () => {
    expect(classifyIntakeError(createApiError('http', 401))).toEqual({ kind: 'unauthorized' })
    expect(classifyIntakeError(createApiError('http', 404))).toEqual({ kind: 'rejected', status: 404, field: 'farmer' })
    expect(classifyIntakeError(createApiError('http', 400))).toEqual({ kind: 'rejected', status: 400, field: null })
    expect(classifyIntakeError(createApiError('http', 403))).toEqual({ kind: 'rejected', status: 403, field: null })
    for (const status of [408, 429, 500, 503]) {
      expect(classifyIntakeError(createApiError('http', status))).toEqual({ kind: 'retryable' })
    }
    expect(classifyIntakeError(createApiError('network'))).toEqual({ kind: 'retryable' })
    expect(classifyIntakeError(new Error('x'))).toEqual({ kind: 'retryable' })
  })
})
