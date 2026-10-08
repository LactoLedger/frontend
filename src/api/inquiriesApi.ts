import { request } from "./http";
import type { ApiResult } from "./http";
import type { Inquiry } from "./types";

// ASSUMED contract: not in the SRS, backend controller not built (the query service
// InquiryQueryService.list exists). See docs/api-assumptions.md.
// Invariant 8: NO Collection Center parameter. The backend scopes by the caller's JWT.
export function listInquiries({
  page,
  limit,
  signal,
}: {
  page: number;
  limit: number;
  signal?: AbortSignal;
}): Promise<ApiResult<Inquiry[]>> {
  return request<Inquiry[]>(`/api/v1/inquiries?page=${page}&limit=${limit}`, {
    signal,
  });
}

// In the SRS (PUT /api/v1/inquiries/:id/reply); backend NOT implemented yet. Admin only.
export async function replyToInquiry(
  inquiryId: string,
  replyText: string,
): Promise<Inquiry> {
  const { data } = await request<Inquiry>(
    `/api/v1/inquiries/${encodeURIComponent(inquiryId)}/reply`,
    { method: "PUT", body: { replyText } },
  );
  return data;
}
