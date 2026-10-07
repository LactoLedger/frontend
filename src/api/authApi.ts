import { request } from "./http";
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
