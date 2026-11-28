import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'
import { setTokenGetter } from '../../api/http'
import { server } from '../../mocks/server'
import { seedSession } from '../../test/renderApp'
import { farmerCache } from './farmerCache'
import { MAX_FARMER_PAGES, refreshFarmerCache } from './refreshFarmerCache'

const farmer = (n: number, registrationComplete = true) => ({
  farmerId: `id-${n}`,
  mobileNumber: `077000${String(n).padStart(4, '0')}`,
  registrationComplete,
})

function pageResponse(page: number, totalPages: number, perPage: number) {
  const items = Array.from({ length: perPage }, (_, i) => ({
    ...farmer(page * 100 + i),
    phoneType: 'FEATURE_PHONE',
    bankDisbursementEligible: false,
    createdAt: null,
  }))
  return HttpResponse.json({
    success: true,
    data: items,
    error: null,
    meta: { total: totalPages * perPage, page, limit: 100, totalPages },
  })
}

function pageHandler(totalPages: number, perPage = 2, onRequest?: (page: number) => void) {
  return http.get('*/api/v1/farmers', ({ request }) => {
    const page = Number(new URL(request.url).searchParams.get('page'))
    onRequest?.(page)
    return pageResponse(page, totalPages, perPage)
  })
}

describe('farmerCache', () => {
  it('stores only the minimised fields', async () => {
    await farmerCache.replaceAll('c-1', [{ ...farmer(1), phoneType: 'X', extra: 'no' } as never])
    const [stored] = await farmerCache.getAll()
    expect(Object.keys(stored).sort()).toEqual(['farmerId', 'mobileNumber', 'registrationComplete'])
  })

  it('replaceAll is atomic: a failure keeps the old data', async () => {
    await farmerCache.replaceAll('c-1', [farmer(1), farmer(2)])
    const unclonable = { ...farmer(3), mobileNumber: (() => 'x') as unknown as string }
    await expect(farmerCache.replaceAll('c-1', [farmer(4), unclonable])).rejects.toBeDefined()
    expect((await farmerCache.getAll()).map((f) => f.farmerId).sort()).toEqual(['id-1', 'id-2'])
  })

  it('treats a cache from a different Collection Center as empty and clears it', async () => {
    await farmerCache.replaceAll('c-1', [farmer(1)])
    expect(await farmerCache.loadForCenter('c-2')).toEqual({ farmers: [], meta: null })
    expect(await farmerCache.getMeta()).toBeNull()
    expect(await farmerCache.getAll()).toEqual([])
  })

  it('clear removes farmers and meta', async () => {
    await farmerCache.replaceAll('c-1', [farmer(1)])
    await farmerCache.clear()
    expect(await farmerCache.getAll()).toEqual([])
    expect(await farmerCache.getMeta()).toBeNull()
  })
})

describe('refreshFarmerCache', () => {
  afterEach(() => setTokenGetter(() => null))

  it('asks for createdAt ascending, 100 per page (the only sort the backend accepts)', async () => {
    await seedSession()
    const queries: URLSearchParams[] = []
    server.use(
      http.get('*/api/v1/farmers', ({ request }) => {
        const url = new URL(request.url)
        queries.push(url.searchParams)
        return pageResponse(Number(url.searchParams.get('page')), 1, 1)
      }),
    )
    await refreshFarmerCache('c-1')
    expect(queries).toHaveLength(1)
    expect(queries[0].get('limit')).toBe('100')
    expect(queries[0].get('sort')).toBe('createdAt')
    expect(queries[0].get('order')).toBe('asc')
  })

  it('downloads the whole list from a server that follows the contract (sort=mobileNumber is a 400)', async () => {
    setTokenGetter(() => 'mock-token') // the default handler checks the caller
    expect(await refreshFarmerCache('c-1')).toBe(25)
    expect(await farmerCache.getAll()).toHaveLength(25)
  })

  it('pages through all pages, stops at totalPages, and replaces on success', async () => {
    await seedSession()
    const pages: number[] = []
    server.use(pageHandler(3, 2, (p) => pages.push(p)))
    expect(await refreshFarmerCache('c-1')).toBe(6)
    expect(pages).toEqual([1, 2, 3])
    expect(await farmerCache.getAll()).toHaveLength(6)
  })

  it('leaves the previous cache untouched when a page fails', async () => {
    await seedSession()
    await farmerCache.replaceAll('c-1', [farmer(1)])
    server.use(
      http.get('*/api/v1/farmers', ({ request }) => {
        const page = Number(new URL(request.url).searchParams.get('page'))
        if (page === 2) return HttpResponse.json({ success: false, error: 'x' }, { status: 500 })
        return pageResponse(page, 3, 2)
      }),
    )
    await expect(refreshFarmerCache('c-1')).rejects.toMatchObject({ status: 500 })
    expect((await farmerCache.getAll()).map((f) => f.farmerId)).toEqual(['id-1'])
  })

  it('leaves the previous cache untouched when aborted', async () => {
    await seedSession()
    await farmerCache.replaceAll('c-1', [farmer(1)])
    server.use(pageHandler(3))
    const controller = new AbortController()
    const pending = refreshFarmerCache('c-1', controller.signal)
    controller.abort()
    await expect(pending).rejects.toBeDefined()
    expect((await farmerCache.getAll()).map((f) => f.farmerId)).toEqual(['id-1'])
  })

  it('honours the safety cap and never stores a partial list', async () => {
    await seedSession()
    await farmerCache.replaceAll('c-1', [farmer(1)])
    const pages: number[] = []
    server.use(pageHandler(MAX_FARMER_PAGES + 50, 1, (p) => pages.push(p)))
    await expect(refreshFarmerCache('c-1')).rejects.toBeDefined()
    expect(pages.length).toBe(MAX_FARMER_PAGES)
    expect((await farmerCache.getAll()).map((f) => f.farmerId)).toEqual(['id-1'])
  })
})
