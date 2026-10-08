import { createApiError } from "./errors";
import { request } from "./http";
import type { ApiResult } from "./http";
import type {
  CollectionCenter,
  NewCollectionCenterBody,
  NewStaffAccountBody,
  StaffAccount,
} from "./types";

// The backend returns only the caller's own Collection Center (SRS §4.3, total is 1).
export async function getOwnCollectionCenter(): Promise<CollectionCenter> {
  const { data } = await request<CollectionCenter[]>(
    "/api/v1/collection-centers?page=1&limit=20",
  );
  const first = Array.isArray(data) ? data[0] : undefined;
  if (!first) throw createApiError("http", 404);
  return first;
}

// Admin only (backend enforces). The created center is NOT visible to its creator (TBD-18).
export async function createCollectionCenter(input: {
  name: string;
  region: string;
}): Promise<CollectionCenter> {
  const body: NewCollectionCenterBody = { name: input.name, region: input.region };
  const { data } = await request<CollectionCenter>("/api/v1/collection-centers", {
    method: "POST",
    body,
  });
  return data;
}

const staffPath = (centerId: string) =>
  `/api/v1/collection-centers/${encodeURIComponent(centerId)}/staff`;

export function listStaff(
  centerId: string,
  page: number,
  limit: number,
  signal?: AbortSignal,
): Promise<ApiResult<StaffAccount[]>> {
  return request<StaffAccount[]>(`${staffPath(centerId)}?page=${page}&limit=${limit}`, {
    signal,
  });
}

// Admin only, own center only. The password goes in the body and nowhere else.
export async function createStaffAccount(
  centerId: string,
  input: NewStaffAccountBody,
): Promise<StaffAccount> {
  const body: NewStaffAccountBody = {
    username: input.username,
    password: input.password,
    role: input.role,
  };
  const { data } = await request<StaffAccount>(staffPath(centerId), {
    method: "POST",
    body,
  });
  return data;
}
