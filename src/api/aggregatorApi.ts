import { clearAggregatorSession, getAggregatorToken } from '../auth/aggregatorSession'
import { createApiError } from './errors'
import { request } from './http'
import type { ApiResult } from './http'
import type { PayoutData, QualityData, VolumeData } from './aggregatorTypes'

// Every Aggregator Management call goes through here (REQ-FUNC-AUTH.4, client side). Read-only: GET only.
// - The token comes from the aggregator session, never from the global Staff token getter.
// - With no aggregator token nothing is sent: otherwise http.ts would fall back to the Staff token.
// - A 401 ends the aggregator session only; the Staff handler is not called.
function aggregatorRequest<T>(path: string, signal?: AbortSignal): Promise<ApiResult<T>> {
  const token = getAggregatorToken()
  if (!token) return Promise.reject(createApiError('http', 401))
  return request<T>(path, {
    auth: true,
    token,
    signal,
    onUnauthorized: () => clearAggregatorSession(true),
  })
}

interface AggregateArgs {
  /** yyyy-MM-dd (UTC day, inclusive). Omit both from and to for the current UTC month. */
  from?: string
  to?: string
  page: number
  limit: number
  signal?: AbortSignal
}

// The backend rejects any other or repeated parameter with a 400, so only these four are ever built.
function query({ from, to, page, limit }: AggregateArgs): string {
  const params = new URLSearchParams()
  if (from !== undefined) params.set('from', from)
  if (to !== undefined) params.set('to', to)
  params.set('page', String(page))
  params.set('limit', String(limit))
  return `?${params.toString()}`
}

export function getVolume(args: AggregateArgs): Promise<ApiResult<VolumeData>> {
  return aggregatorRequest<VolumeData>(`/api/v1/aggregate/volume${query(args)}`, args.signal)
}

export function getQuality(args: AggregateArgs): Promise<ApiResult<QualityData>> {
  return aggregatorRequest<QualityData>(`/api/v1/aggregate/quality${query(args)}`, args.signal)
}

export function getPayouts(args: AggregateArgs): Promise<ApiResult<PayoutData>> {
  return aggregatorRequest<PayoutData>(`/api/v1/aggregate/payouts${query(args)}`, args.signal)
}
