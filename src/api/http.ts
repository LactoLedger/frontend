import { API_BASE_URL } from "../config/env";
import { createApiError } from "./errors";
import type { Envelope, PageMeta } from "./types";

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown; // FormData is sent as-is (browser sets the multipart boundary)
  signal?: AbortSignal;
  auth?: boolean; // default true
  /** Extra headers. Never override Authorization or the Content-Type rules. */
  headers?: Record<string, string>;
  /** Explicit bearer token; overrides the token getter (needed inside the Service Worker). */
  token?: string;
}

export interface ApiResult<T> {
  data: T;
  meta: PageMeta | null;
}

// The auth layer supplies the token and the unauthorized handler; this module never redirects.
let tokenGetter: () => string | null = () => null;
let unauthorizedHandler: (() => void) | null = null;

export function setTokenGetter(getter: () => string | null): void {
  tokenGetter = getter;
}

// Fires for 401 on non-login calls only (a 401 on login means bad credentials).
export function onUnauthorized(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

async function readEnvelope<T>(
  response: Response,
): Promise<Envelope<T> | null> {
  try {
    const text = await response.text();
    if (text.trim() === "") return null;
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Envelope<T>)
      : null;
  } catch {
    return null;
  }
}

export async function request<T>(
  path: string,
  { method = "GET", body, signal, auth = true, headers: extraHeaders, token: explicitToken }: RequestOptions = {},
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { Accept: "application/json" };
  for (const [name, value] of Object.entries(extraHeaders ?? {})) {
    const lower = name.toLowerCase();
    if (lower !== "authorization" && lower !== "content-type") headers[name] = value;
  }
  let payload: BodyInit | undefined;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  if (auth) {
    const token = explicitToken ?? tokenGetter();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: payload,
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError")
      throw error;
    throw createApiError("network");
  }

  const envelope = await readEnvelope<T>(response);

  if (!response.ok) {
    if (response.status === 401 && auth) unauthorizedHandler?.();
    throw createApiError("http", response.status, envelope?.error);
  }
  if (envelope === null || envelope.success === false) {
    throw createApiError("parse", response.status, envelope?.error);
  }
  return { data: envelope.data as T, meta: envelope.meta ?? null };
}
