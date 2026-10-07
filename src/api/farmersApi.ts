import { request } from './http'
import type { ApiResult } from './http'
import type { FarmerListItem } from './types'

export interface ListFarmersParams {
  page?: number
  limit?: number
  search?: string
  sort?: 'mobileNumber' | 'createdAt'
  order?: 'asc' | 'desc'
  signal?: AbortSignal
}

// GET /api/v1/farmers: own Collection Center only (SRS §4.3.4).
export function listFarmers({
  signal,
  ...params
}: ListFarmersParams = {}): Promise<ApiResult<FarmerListItem[]>> {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(key, String(value))
  }
  const suffix = query.size > 0 ? `?${query.toString()}` : ''
  return request<FarmerListItem[]>(`/api/v1/farmers${suffix}`, { signal })
}
