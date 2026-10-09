import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { sessionPhase } from './sessionPhase'

const time = fc.integer({ min: 0, max: 4_000_000_000_000 })
const grace = fc.integer({ min: 0, max: 100_000_000 })

describe('sessionPhase (REQ-FUNC-AUTH.5, grace mode)', () => {
  it('has exactly one of three phases for any input', () => {
    fc.assert(
      fc.property(time, time, fc.boolean(), grace, (now, expiresAt, online, graceMs) => {
        expect(['valid', 'limited', 'ended']).toContain(sessionPhase({ now, expiresAt, online, graceMs }))
      }),
    )
  })

  it('is valid exactly before expiresAt, whatever the online flag', () => {
    fc.assert(
      fc.property(time, time, fc.boolean(), grace, (now, expiresAt, online, graceMs) => {
        const phase = sessionPhase({ now, expiresAt, online, graceMs })
        expect(phase === 'valid').toBe(now < expiresAt)
      }),
    )
  })

  it('never returns to valid and never returns from ended as time grows', () => {
    fc.assert(
      fc.property(time, time, time, fc.boolean(), grace, (a, b, expiresAt, online, graceMs) => {
        const [early, late] = a <= b ? [a, b] : [b, a]
        const p1 = sessionPhase({ now: early, expiresAt, online, graceMs })
        const p2 = sessionPhase({ now: late, expiresAt, online, graceMs })
        const rank = { valid: 0, limited: 1, ended: 2 } as const
        expect(rank[p2]).toBeGreaterThanOrEqual(rank[p1])
      }),
    )
  })

  it('is limited only when expired, offline and inside the window', () => {
    fc.assert(
      fc.property(time, time, fc.boolean(), grace, (now, expiresAt, online, graceMs) => {
        const limited = sessionPhase({ now, expiresAt, online, graceMs }) === 'limited'
        expect(limited).toBe(!online && now >= expiresAt && now < expiresAt + graceMs)
      }),
    )
  })

  it('has exact boundaries', () => {
    const base = { expiresAt: 1000, graceMs: 500 }
    expect(sessionPhase({ ...base, now: 999, online: true })).toBe('valid')
    expect(sessionPhase({ ...base, now: 1000, online: true })).toBe('ended')
    expect(sessionPhase({ ...base, now: 1000, online: false })).toBe('limited')
    expect(sessionPhase({ ...base, now: 1499, online: false })).toBe('limited')
    expect(sessionPhase({ ...base, now: 1500, online: false })).toBe('ended')
    expect(sessionPhase({ ...base, now: 1200, online: true })).toBe('ended')
  })

  it('fails closed on an unparseable expiry', () => {
    expect(sessionPhase({ now: 1, expiresAt: Number.NaN, online: false, graceMs: 10 })).toBe('ended')
  })
})
