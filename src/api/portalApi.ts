import { clearPortalSession, getPortalToken } from '../auth/portalSession'
import { createApiError } from './errors'
import { request } from './http'
import type { ApiResult, RequestOptions } from './http'
import type { DashboardData, SmsReceipt } from './portalTypes'
import type { Inquiry } from './types'

// Every Farmer Portal call goes through here (REQ-FUNC-PORTAL.10, client side).
// - The token comes from the portal session, never from the global Staff token getter.
// - With no portal token nothing is sent: otherwise http.ts would fall back to the Staff token.
// - A 401 ends the portal session only; the Staff handler is not called.
// The client NEVER sends farmerId or collectionCenterId: the backend takes the Farmer from the token.
function portalRequest<T>(
  path: string,
  options: Omit<RequestOptions, 'auth' | 'token' | 'onUnauthorized'> = {},
): Promise<ApiResult<T>> {
  const token = getPortalToken()
  if (!token) return Promise.reject(createApiError('http', 401))
  return request<T>(path, {
    ...options,
    auth: true,
    token,
    onUnauthorized: () => clearPortalSession(true),
  })
}

interface PageArgs {
  page: number
  limit: number
  signal?: AbortSignal
}

export function listReceipts({ page, limit, signal }: PageArgs): Promise<ApiResult<SmsReceipt[]>> {
  return portalRequest<SmsReceipt[]>(`/api/v1/portal/receipts?page=${page}&limit=${limit}`, { signal })
}

// months: 1 to 24, backend default 6 (TBD-35). Omit to use the default.
export async function getDashboard(months?: number, signal?: AbortSignal): Promise<DashboardData> {
  const query = months === undefined ? '' : `?months=${months}`
  const { data } = await portalRequest<DashboardData>(`/api/v1/portal/dashboard${query}`, { signal })
  return data
}

export function listPortalInquiries({ page, limit, signal }: PageArgs): Promise<ApiResult<Inquiry[]>> {
  return portalRequest<Inquiry[]>(`/api/v1/portal/inquiries?page=${page}&limit=${limit}`, { signal })
}

// Text only (D3): the body is exactly { inquiryText }.
export async function submitInquiry(inquiryText: string, signal?: AbortSignal): Promise<Inquiry> {
  const { data } = await portalRequest<Inquiry>('/api/v1/inquiries', {
    method: 'POST',
    body: { inquiryText },
    signal,
  })
  return data
}
