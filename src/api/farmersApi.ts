import { request } from "./http";
import type { ApiResult } from "./http";
import type {
  BankDetailsBody,
  BankDetailsResult,
  FarmerDetail,
  FarmerListItem,
  FarmerRecord,
  NewFarmerBody,
  PhoneType,
  PhoneTypeResult,
} from "./types";

export interface ListFarmersParams {
  page?: number;
  limit?: number;
  search?: string;
  sort?: "createdAt"; // the server rejects any other sort: mobile numbers are encrypted (ADR-0015 D1)
  order?: "asc" | "desc";
  signal?: AbortSignal;
}

const farmerPath = (farmerId: string) =>
  `/api/v1/farmers/${encodeURIComponent(farmerId)}`;

// GET /api/v1/farmers: own Collection Center only (SRS §4.3.4).
export function listFarmers({
  signal,
  ...params
}: ListFarmersParams = {}): Promise<ApiResult<FarmerListItem[]>> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  return request<FarmerListItem[]>(`/api/v1/farmers${suffix}`, { signal });
}

// Bodies are built field by field from validated values, never by spreading a form object.
export async function registerFarmer(input: {
  mobileNumber: string;
  phoneType: PhoneType;
  contactDetails: string;
}): Promise<FarmerRecord> {
  const body: NewFarmerBody = {
    mobileNumber: input.mobileNumber,
    phoneType: input.phoneType,
  };
  if (input.contactDetails !== "") body.contactDetails = input.contactDetails;
  const { data } = await request<FarmerRecord>("/api/v1/farmers", {
    method: "POST",
    body,
  });
  return data;
}

// No body and no timestamp: the server logs the consent time itself (REQ-FUNC-PDPA.2).
export async function recordConsent(farmerId: string): Promise<FarmerRecord> {
  const { data } = await request<FarmerRecord>(
    `${farmerPath(farmerId)}/consent`,
    { method: "POST" },
  );
  return data;
}

export async function putBankDetails(
  farmerId: string,
  input: BankDetailsBody,
): Promise<BankDetailsResult> {
  const body: BankDetailsBody = {
    bankName: input.bankName,
    accountNumber: input.accountNumber,
    accountHolderName: input.accountHolderName,
  };
  const { data } = await request<BankDetailsResult>(
    `${farmerPath(farmerId)}/bank-details`,
    { method: "PUT", body },
  );
  return data;
}

export async function updatePhoneType(
  farmerId: string,
  phoneType: PhoneType,
): Promise<PhoneTypeResult> {
  const { data } = await request<PhoneTypeResult>(
    `${farmerPath(farmerId)}/phone-type`,
    { method: "PATCH", body: { phoneType } },
  );
  return data;
}

// A blank value clears the contact details (ADR-0006 addendum 4e).
export async function updateContactDetails(
  farmerId: string,
  contactDetails: string,
): Promise<FarmerDetail> {
  const { data } = await request<FarmerDetail>(
    `${farmerPath(farmerId)}/contact-details`,
    { method: "PATCH", body: { contactDetails } },
  );
  return data;
}

export async function getFarmer(
  farmerId: string,
  signal?: AbortSignal,
): Promise<FarmerDetail> {
  const { data } = await request<FarmerDetail>(farmerPath(farmerId), { signal });
  return data;
}
