import { createApiError } from '../../api/errors'
import { listFarmers } from '../../api/farmersApi'
import type { CachedFarmer } from './farmerCache'
import { farmerCache } from './farmerCache'

const PAGE_LIMIT = 100
export const MAX_FARMER_PAGES = 200 // hard safety cap

// Downloads every page, then replaces the cache in one transaction. A failed or aborted
// refresh leaves the previous cache untouched. Hitting the cap is a failure, never a silent partial list.
export async function refreshFarmerCache(
  collectionCenterId: string,
  signal?: AbortSignal,
): Promise<number> {
  const collected: CachedFarmer[] = []
  let page = 1
  let totalPages: number
  do {
    if (page > MAX_FARMER_PAGES) throw createApiError('http', 500)
    const { data, meta } = await listFarmers({
      page,
      limit: PAGE_LIMIT,
      sort: 'mobileNumber',
      order: 'asc',
      signal,
    })
    for (const farmer of data) {
      collected.push({
        farmerId: farmer.farmerId,
        mobileNumber: farmer.mobileNumber,
        registrationComplete: farmer.registrationComplete,
      })
    }
    totalPages = meta?.totalPages ?? 1
    page += 1
  } while (page <= totalPages)

  signal?.throwIfAborted()
  await farmerCache.replaceAll(collectionCenterId, collected)
  return collected.length
}
