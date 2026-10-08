import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'
import { server } from '../mocks/server'
import { request, setTokenGetter } from './http'

afterEach(() => setTokenGetter(() => null))

function capture() {
  const seen: Headers[] = []
  server.use(
    http.post('*/api/v1/thing', ({ request: req }) => {
      seen.push(req.headers)
      return HttpResponse.json({ success: true, data: null, error: null, meta: null })
    }),
  )
  return seen
}

describe('request() headers and token options (Stage 3)', () => {
  it('merges extra headers', async () => {
    const seen = capture()
    await request('/api/v1/thing', { method: 'POST', body: {}, headers: { 'Idempotency-Key': 'k-1', 'X-Recorded-At': 't' } })
    expect(seen[0].get('Idempotency-Key')).toBe('k-1')
    expect(seen[0].get('X-Recorded-At')).toBe('t')
    expect(seen[0].get('Content-Type')).toBe('application/json')
  })

  it('never lets extra headers override Authorization or Content-Type', async () => {
    const seen = capture()
    setTokenGetter(() => 'getter-token')
    await request('/api/v1/thing', {
      method: 'POST',
      body: {},
      headers: { authorization: 'Bearer evil', 'content-type': 'text/plain' },
    })
    expect(seen[0].get('Authorization')).toBe('Bearer getter-token')
    expect(seen[0].get('Content-Type')).toBe('application/json')
  })

  it('an explicit token overrides the token getter', async () => {
    const seen = capture()
    setTokenGetter(() => 'getter-token')
    await request('/api/v1/thing', { method: 'POST', body: {}, token: 'explicit' })
    expect(seen[0].get('Authorization')).toBe('Bearer explicit')
  })

  it('works with an explicit token and no getter (Service Worker case)', async () => {
    const seen = capture()
    await request('/api/v1/thing', { method: 'POST', body: {}, token: 'sw-token' })
    expect(seen[0].get('Authorization')).toBe('Bearer sw-token')
  })
})
