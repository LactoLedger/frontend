import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearPortalSession, getPortalSessionState, setPortalSession } from "../auth/portalSession";
import { server } from "../mocks/server";
import { onUnauthorized, setTokenGetter } from "./http";
import { getDashboard, listPortalInquiries, listReceipts, submitInquiry } from "./portalApi";

afterEach(() => {
  onUnauthorized(null);
  setTokenGetter(() => null);
  clearPortalSession();
  vi.restoreAllMocks();
});

const okEnvelope = (data: unknown) =>
  HttpResponse.json({ success: true, data, error: null, meta: null });

function signIn() {
  setPortalSession({ token: "portal-token", expiresAt: new Date(Date.now() + 60_000).toISOString() });
}

describe("portal API (REQ-FUNC-PORTAL.10)", () => {
  it("never puts farmerId or collectionCenterId in a URL or body", async () => {
    signIn();
    const seen: { url: string; body: string }[] = [];
    server.use(
      http.all("*/api/v1/*", async ({ request }) => {
        seen.push({ url: request.url, body: await request.text() });
        return okEnvelope([]);
      }),
    );
    await listReceipts({ page: 1, limit: 20 });
    await getDashboard(6);
    await listPortalInquiries({ page: 1, limit: 20 });
    await submitInquiry("Hello");
    expect(seen).toHaveLength(4);
    for (const { url, body } of seen) {
      expect(url).not.toMatch(/farmerId|collectionCenterId/i);
      expect(body).not.toMatch(/farmerId|collectionCenterId/i);
    }
  });

  it("sends the portal token even when the global Staff token getter is set", async () => {
    signIn();
    setTokenGetter(() => "staff-token");
    let header: string | null = null;
    server.use(
      http.get("*/api/v1/portal/receipts", ({ request }) => {
        header = request.headers.get("Authorization");
        return okEnvelope([]);
      }),
    );
    await listReceipts({ page: 1, limit: 20 });
    expect(header).toBe("Bearer portal-token");
  });

  it("does not call fetch at all without a portal token, and rejects with a 401", async () => {
    setTokenGetter(() => "staff-token");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    await expect(listReceipts({ page: 1, limit: 20 })).rejects.toMatchObject({
      isApiError: true,
      kind: "http",
      status: 401,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("ends the portal session on a 401 and does not call the global handler", async () => {
    signIn();
    const global = vi.fn();
    onUnauthorized(global);
    server.use(
      http.get("*/api/v1/portal/dashboard", () =>
        HttpResponse.json({ success: false, error: "x" }, { status: 401 }),
      ),
    );
    await expect(getDashboard()).rejects.toMatchObject({ status: 401 });
    expect(getPortalSessionState()).toEqual({ session: null, expired: true });
    expect(global).not.toHaveBeenCalled();
  });

  it("submitInquiry sends exactly { inquiryText }", async () => {
    signIn();
    let body: unknown;
    server.use(
      http.post("*/api/v1/inquiries", async ({ request }) => {
        body = await request.json();
        return okEnvelope({});
      }),
    );
    await submitInquiry("Please check my last receipt.");
    expect(body).toEqual({ inquiryText: "Please check my last receipt." });
  });
});
