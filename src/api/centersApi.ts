import { createApiError } from "./errors";
import { request } from "./http";
import type { CollectionCenter } from "./types";

// The backend returns only the caller's own Collection Center (SRS §4.3, total is 1).
export async function getOwnCollectionCenter(): Promise<CollectionCenter> {
  const { data } = await request<CollectionCenter[]>(
    "/api/v1/collection-centers?page=1&limit=20",
  );
  const first = Array.isArray(data) ? data[0] : undefined;
  if (!first) throw createApiError("http", 404);
  return first;
}
