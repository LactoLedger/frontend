import fc from "fast-check";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearAggregatorSession, getAggregatorSessionState, setAggregatorSession } from "../auth/aggregatorSession";
import { clearPortalSession, setPortalSession } from "../auth/portalSession";
import { server } from "../mocks/server";
import * as aggregatorApi from "./aggregatorApi";
import { getPayouts, getQuality, getVolume } from "./aggregatorApi";
import { onUnauthorized, setTokenGetter } from "./http";

afterEach(() => {
  onUnauthorized(null);
  setTokenGetter(() => null);
  clearAggregatorSession();
  clearPortalSession();
  vi.restoreAllMocks();
});

const okEnvelope = (data: unknown) => HttpResponse.json({ success: true, data, error: null, meta: null });

function signIn() {
  setAggregatorSession({ token: "aggregator-token", expiresAt: new Date(Date.now() + 60_000).toISOString() });
}

const ROUTES = ["volume", "quality", "payouts"] as const;
const CALLS = { volume: getVolume, quality: getQuality, payouts: getPayouts };

describe("aggregator API (REQ-FUNC-AUTH.4)", () => {
  it("sends the aggregator token even when Staff and portal tokens exist", async () => {
    signIn();
    setTokenGetter(() => "staff-token");
    setPortalSession({ token: "portal-token", expiresAt: new Date(Date.now() + 60_000).toISOString() });
    const headers: (string | null)[] = [];
    server.use(
      http.get("*/api/v1/aggregate/:kind", ({ request }) => {
        headers.push(request.headers.get("Authorization"));
        return okEnvelope({});
      }),
    );
    for (const kind of ROUTES) await CALLS[kind]({ page: 1, limit: 20 });
    expect(headers).toEqual(Array(3).fill("Bearer aggregator-token"));
  });

  it("does not call fetch at all without an aggregator token, and rejects with a 401", async () => {
    setTokenGetter(() => "staff-token");
    setPortalSession({ token: "portal-token", expiresAt: new Date(Date.now() + 60_000).toISOString() });
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    for (const kind of ROUTES) {
      await expect(CALLS[kind]({ page: 1, limit: 20 })).rejects.toMatchObject({
        isApiError: true,
        kind: "http",
        status: 401,
      });
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("a 401 ends only the aggregator session (not the Staff handler, not the portal session)", async () => {
    signIn();
    const staffHandler = vi.fn();
    onUnauthorized(staffHandler);
    setPortalSession({ token: "portal-token", expiresAt: new Date(Date.now() + 60_000).toISOString() });
    server.use(
      http.get("*/api/v1/aggregate/volume", () =>
        HttpResponse.json({ success: false, data: null, error: "x", meta: null }, { status: 401 }),
      ),
    );
    await expect(getVolume({ page: 1, limit: 20 })).rejects.toMatchObject({ status: 401 });
    expect(getAggregatorSessionState()).toEqual({ session: null, expired: true });
    expect(staffHandler).not.toHaveBeenCalled();
    const { getPortalToken } = await import("../auth/portalSession");
    expect(getPortalToken()).toBe("portal-token");
  });

  it("a 403 or 400 leaves the aggregator session in place", async () => {
    signIn();
    server.use(
      http.get("*/api/v1/aggregate/volume", () =>
        HttpResponse.json({ success: false, data: null, error: "x", meta: null }, { status: 403 }),
      ),
    );
    await expect(getVolume({ page: 1, limit: 20 })).rejects.toMatchObject({ status: 403 });
    expect(getAggregatorSessionState().session).not.toBeNull();
  });

  it("returns { data, meta } from the real mock contract", async () => {
    signIn();
    setAggregatorSession({ token: "mock-aggregator-token", expiresAt: new Date(Date.now() + 60_000).toISOString() });
    const { data, meta } = await getVolume({ from: "2026-07-01", to: "2026-07-31", page: 1, limit: 2 });
    expect(data.period).toEqual({ from: "2026-07-01", to: "2026-07-31" });
    expect(data.centers).toHaveLength(2);
    expect(meta).toMatchObject({ total: 6, page: 1, limit: 2, totalPages: 3 });
  });

  it("the URL query is exactly from, to, page and limit (property test)", async () => {
    signIn();
    const seen: URL[] = [];
    server.use(
      http.get("*/api/v1/aggregate/:kind", ({ request }) => {
        seen.push(new URL(request.url));
        return okEnvelope({});
      }),
    );
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...ROUTES),
        fc.option(fc.string(), { nil: undefined }),
        fc.option(fc.string(), { nil: undefined }),
        fc.integer({ min: 1, max: 1000 }),
        fc.integer({ min: 1, max: 100 }),
        async (kind, from, to, page, limit) => {
          seen.length = 0;
          // Extra properties a careless caller might pass must never reach the URL.
          const args = { from, to, page, limit, farmerId: "f", collectionCenterId: "c" } as Parameters<typeof getVolume>[0];
          await CALLS[kind](args);
          const url = seen[0];
          const keys = [...url.searchParams.keys()];
          const expected = [...(from !== undefined ? ["from"] : []), ...(to !== undefined ? ["to"] : []), "page", "limit"];
          expect(keys).toEqual(expected);
          expect(url.searchParams.get("page")).toBe(String(page));
          expect(url.searchParams.get("limit")).toBe(String(limit));
          expect(url.search).not.toMatch(/farmerId|collectionCenterId/i);
          expect(url.pathname).toBe(`/api/v1/aggregate/${kind}`);
        },
      ),
      { numRuns: 40 },
    );
  });

  it("exports GET functions only", () => {
    expect(Object.keys(aggregatorApi).sort()).toEqual(["getPayouts", "getQuality", "getVolume"]);
  });
});
