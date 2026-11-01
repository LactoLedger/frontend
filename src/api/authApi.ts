import { request } from "./http";
import type { PortalLoginData } from "./portalTypes";
import type { LoginData } from "./types";

// Login is unauthenticated: auth=false so a 401 means bad credentials, not an expired session.
export async function staffLogin(
  username: string,
  password: string,
): Promise<LoginData> {
  const { data } = await request<LoginData>("/api/v1/auth/staff/login", {
    method: "POST",
    body: { username, password },
    auth: false,
  });
  return data;
}

// Farmer Portal login: auth=false (a 401 means the sign-in failed, never an expired session).
// The backend answers 401 identically for every cause (ADR-0004 F4): the client cannot tell them apart.
export async function portalLogin(
  mobileNumber: string,
  password: string,
): Promise<PortalLoginData> {
  const { data } = await request<PortalLoginData>("/api/v1/auth/portal/login", {
    method: "POST",
    body: { mobileNumber, password },
    auth: false,
  });
  return data;
}

// Aggregator Management login: auth=false (a 401 means the sign-in failed, never an expired session).
// The backend answers 401 for any bad credential.
export async function aggregatorLogin(
  username: string,
  password: string,
): Promise<LoginData> {
  const { data } = await request<LoginData>("/api/v1/auth/aggregator/login", {
    method: "POST",
    body: { username, password },
    auth: false,
  });
  return data;
}
