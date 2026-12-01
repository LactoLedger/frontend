import { UPLOAD_TIMEOUT_MS } from "../config/timeouts";
import { request } from "./http";
import type { ApiResult } from "./http";
import type { Disbursement, DisbursementHistoryEntry, DisbursementRequest, FarmerBalance } from "./types";

// Every Disbursement endpoint is isolated in this module. See docs/api-assumptions.md and
// docs/open-contract-questions.md. Invariant 10: LactoLedger records payments, it never moves money.
// Invariant 8: NO Collection Center id is ever sent; the backend scopes by the caller's JWT.
// Bodies are built field by field from validated values. Multipart bodies use FormData and the
// browser sets the Content-Type (with the boundary). File names are never logged or put in URLs.

const disbursementPath = (id: string) => `/api/v1/disbursements/${encodeURIComponent(id)}`;

// POST /api/v1/disbursements. Admin only. 201 = new Disbursement in INITIATED (the Ledger is NOT
// changed yet). The Idempotency-Key header is sent on create (ADR-0007 extension).
export async function createDisbursement(
  body: DisbursementRequest,
  idempotencyKey: string,
): Promise<Disbursement> {
  const payload: DisbursementRequest = {
    farmerId: body.farmerId,
    method: body.method,
    amount: body.amount,
    date: body.date,
    frequencyContext: body.frequencyContext,
  };
  const { data } = await request<Disbursement>("/api/v1/disbursements", {
    method: "POST",
    body: payload,
    headers: { "Idempotency-Key": idempotencyKey },
  });
  return data;
}

// PUT /api/v1/disbursements/:id/proof-of-payment. multipart/form-data, field `proofFile`.
// 200 = the Disbursement, now CONFIRMED (the server goes INITIATED, PROOF_UPLOADED, CONFIRMED in one call).
export async function uploadProofOfPayment(id: string, file: File): Promise<Disbursement> {
  const form = new FormData();
  form.append("proofFile", file);
  const { data } = await request<Disbursement>(`${disbursementPath(id)}/proof-of-payment`, {
    method: "PUT",
    body: form,
    timeoutMs: UPLOAD_TIMEOUT_MS,
  });
  return data;
}

// POST /api/v1/disbursements/:id/reversal. multipart/form-data: `justificationFile` + `reason`.
// 201 = the new Reversal Disbursement linked to the original. The backend IGNORES Idempotency-Key
// here (a repeat after success is 409); the header is still sent.
// TBD-03: the Reversal is self-approved by the same Admin (DISB.8, currently adopted).
export async function createReversal(
  id: string,
  input: { reason: string; justificationFile: File },
  idempotencyKey: string,
): Promise<Disbursement> {
  const form = new FormData();
  form.append("reason", input.reason);
  form.append("justificationFile", input.justificationFile);
  const { data } = await request<Disbursement>(`${disbursementPath(id)}/reversal`, {
    method: "POST",
    body: form,
    headers: { "Idempotency-Key": idempotencyKey },
    timeoutMs: UPLOAD_TIMEOUT_MS,
  });
  return data;
}

// GET /api/v1/disbursements?page&limit&status&farmerId, scoped by the caller's center, newest
// first. Reads return more fields than writes (TBD-39).
export function listDisbursements({
  page,
  limit,
  status,
  farmerId,
  signal,
}: {
  page: number;
  limit: number;
  status?: string;
  farmerId?: string;
  signal?: AbortSignal;
}): Promise<ApiResult<Disbursement[]>> {
  const query = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (status) query.set("status", status);
  if (farmerId) query.set("farmerId", farmerId);
  return request<Disbursement[]>(`/api/v1/disbursements?${query.toString()}`, { signal });
}

// GET /api/v1/disbursements/:id (TBD-39).
export async function getDisbursement(id: string, signal?: AbortSignal): Promise<Disbursement> {
  const { data } = await request<Disbursement>(disbursementPath(id), { signal });
  return data;
}

// GET /api/v1/disbursements/:id/history?page&limit. Admin only (Staff gets 403), limit <= 100.
// A Reversal id resolves to its original.
export async function getDisbursementHistory(
  id: string,
  signal?: AbortSignal,
): Promise<DisbursementHistoryEntry[]> {
  const { data } = await request<DisbursementHistoryEntry[]>(
    `${disbursementPath(id)}/history?page=1&limit=100`,
    { signal },
  );
  return data;
}

// POST /api/v1/disbursements/:id/flag, body { reason } (max 500). Moves a CONFIRMED record to
// DISPUTED and returns the updated record. 400 bad reason, 409 not flaggable.
export async function flagDisbursement(id: string, reason: string): Promise<Disbursement> {
  const { data } = await request<Disbursement>(`${disbursementPath(id)}/flag`, {
    method: "POST",
    body: { reason },
  });
  return data;
}

// ASSUMED: GET /api/v1/farmers/:farmerId/ledger returning { farmerId, balance }. Display only.
export async function getFarmerBalance(
  farmerId: string,
  signal?: AbortSignal,
): Promise<FarmerBalance> {
  const { data } = await request<FarmerBalance>(
    `/api/v1/farmers/${encodeURIComponent(farmerId)}/ledger`,
    { signal },
  );
  return data;
}
