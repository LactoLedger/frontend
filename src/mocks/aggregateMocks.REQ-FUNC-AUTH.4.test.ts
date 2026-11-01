import { afterEach, describe, expect, it, vi } from "vitest";
import { getPayouts, getQuality, getVolume } from "../api/aggregatorApi";
import { setAggregatorSession } from "../auth/aggregatorSession";
import {
  AGGREGATE_CENTERS,
  AGGREGATE_CENTERS_EARLIER,
  AGGREGATE_TOTALS,
  AGGREGATE_TOTALS_EARLIER,
  AGGREGATOR_SESSION_MS,
  AGGREGATOR_TOKEN,
} from "./aggregateMocks";
import { db } from "./mockDb";

// The wire carries JSON numbers (43.5, 0). Text -> integer hundredths, so the test sums exactly (no float error).
function cents(value: number): bigint {
  const [whole, frac = ""] = String(value).split(".");
  return BigInt(whole) * 100n + BigInt(frac.padEnd(2, "0"));
}
type Field = "totalVolumeLiters" | "earnedAmount" | "paidAmount" | "reversedAmount";
const sumOf = (field: Field, centers = AGGREGATE_CENTERS) =>
  centers.reduce((total, c) => total + cents(c[field]), 0n);

function signIn(token = AGGREGATOR_TOKEN) {
  setAggregatorSession({ token, expiresAt: new Date(Date.now() + 60_000).toISOString() });
}

async function raw(path: string, token: string | null = AGGREGATOR_TOKEN) {
  const response = await fetch(`http://api.test${path}`, token ? { headers: { Authorization: `Bearer ${token}` } } : {});
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

describe("aggregate mocks (REQ-FUNC-AUTH.4)", () => {
  it("the hand-written totals equal the rows (exact decimals)", () => {
    expect(sumOf("totalVolumeLiters")).toBe(cents(AGGREGATE_TOTALS.totalVolumeLiters));
    expect(sumOf("earnedAmount")).toBe(cents(AGGREGATE_TOTALS.earnedAmount));
    expect(sumOf("paidAmount")).toBe(cents(AGGREGATE_TOTALS.paidAmount));
    expect(sumOf("reversedAmount")).toBe(cents(AGGREGATE_TOTALS.reversedAmount));
  });

  it("the earlier-period totals equal their rows too, and differ from the current ones", () => {
    for (const field of ["totalVolumeLiters", "earnedAmount", "paidAmount", "reversedAmount"] as const) {
      expect(sumOf(field, AGGREGATE_CENTERS_EARLIER)).toBe(cents(AGGREGATE_TOTALS_EARLIER[field]));
    }
    expect(AGGREGATE_TOTALS_EARLIER.totalVolumeLiters).not.toBe(AGGREGATE_TOTALS.totalVolumeLiters);
  });

  it("decimals are JSON numbers and a request before this month returns the earlier set", async () => {
    signIn();
    const now = new Date();
    const from = `${now.getUTCFullYear() - 1}-01-01`;
    const to = `${now.getUTCFullYear() - 1}-03-31`;
    const earlier = await getVolume({ from, to, page: 1, limit: 100 });
    expect(earlier.data.totalVolumeLiters).toBe(AGGREGATE_TOTALS_EARLIER.totalVolumeLiters);
    const current = await getVolume({ page: 1, limit: 100 });
    expect(typeof current.data.totalVolumeLiters).toBe("number");
    expect(current.data.totalVolumeLiters).toBe(AGGREGATE_TOTALS.totalVolumeLiters);
  });

  it("lists every Center, sorted by name then id, including one with no activity", async () => {
    signIn();
    const { data } = await getVolume({ page: 1, limit: 100 });
    expect(data.centers.map((c) => c.collectionCenterId)).toEqual([
      "mock-agg-center-1",
      "mock-agg-center-2",
      "mock-agg-center-6",
      "mock-agg-center-3",
      "mock-agg-center-4",
      "mock-agg-center-5",
    ]);
    expect(data.centers.at(-1)?.totalVolumeLiters).toBe(0);
    const quality = await getQuality({ page: 1, limit: 100 });
    expect(quality.data.centers.at(-1)).toMatchObject({ averageFatPercent: null, averageSnfPercent: null });
    expect(quality.data.centers.map((c) => c.collectionCenterId)).toEqual(data.centers.map((c) => c.collectionCenterId));
  });

  it("the same page and limit give the same Centers on all three routes; totals cover all Centers", async () => {
    signIn();
    const args = { page: 2, limit: 2 };
    const [volume, quality, payouts] = await Promise.all([getVolume(args), getQuality(args), getPayouts(args)]);
    const ids = volume.data.centers.map((c) => c.collectionCenterId);
    expect(quality.data.centers.map((c) => c.collectionCenterId)).toEqual(ids);
    expect(payouts.data.centers.map((c) => c.collectionCenterId)).toEqual(ids);
    expect(volume.data.totalVolumeLiters).toBe(AGGREGATE_TOTALS.totalVolumeLiters);
    expect(payouts.data.reversedAmount).toBe(AGGREGATE_TOTALS.reversedAmount);
    expect(payouts.meta).toEqual({ total: 6, page: 2, limit: 2, totalPages: 3 });
  });

  it("a request whose from is before 2020-01-01 returns zeros and null averages", async () => {
    signIn();
    const volume = await getVolume({ from: "2019-12-31", to: "2020-01-31", page: 1, limit: 100 });
    expect(volume.data.totalVolumeLiters).toBe(0);
    expect(volume.data.centers.every((c) => c.totalVolumeLiters === 0)).toBe(true);
    const quality = await getQuality({ from: "2019-12-31", to: "2020-01-31", page: 1, limit: 100 });
    expect(quality.data.averageFatPercent).toBeNull();
    expect(quality.data.centers.every((c) => c.averageSnfPercent === null)).toBe(true);
  });

  it("answers 400 for anything the backend rejects, and accepts exactly 366 days", async () => {
    const bad = [
      "?farmerId=x",
      "?collectionCenterId=x",
      "?page=1&page=2",
      "?from=2026-07-01&from=2026-07-02",
      "?from=2026-13-01",
      "?from=2026-02-30",
      "?from=2026-07-31&to=2026-07-01",
      "?from=2025-01-01&to=2026-01-02",
      "?page=0",
      "?page=-1",
      "?page=x",
      "?limit=0",
      "?limit=101",
      "?sort=name",
    ];
    for (const kind of ["volume", "quality", "payouts"]) {
      for (const query of bad) {
        const { status, body } = await raw(`/api/v1/aggregate/${kind}${query}`);
        expect([query, status]).toEqual([query, 400]);
        expect(body.error).toBe("Invalid request");
      }
    }
    expect((await raw("/api/v1/aggregate/volume?from=2025-01-01&to=2026-01-01")).status).toBe(200);
  });

  it("answers 401 without a token and 403 for Staff and Farmer tokens", async () => {
    expect((await raw("/api/v1/aggregate/volume", null)).status).toBe(401);
    expect((await raw("/api/v1/aggregate/volume", "bogus")).status).toBe(401);
    expect((await raw("/api/v1/aggregate/quality", "mock-token")).status).toBe(403);
    expect((await raw("/api/v1/aggregate/payouts", "mock-token-staff")).status).toBe(403);
    expect((await raw("/api/v1/aggregate/payouts", "mock-farmer-token-1")).status).toBe(403);
  });

  it("login: one demo identity, one 401 body for every failure", async () => {
    const post = (body: unknown) =>
      fetch("http://api.test/api/v1/auth/aggregator/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    const good = await post({ username: "demo-aggregator", password: "demo-password" });
    expect(((await good.json()) as { data: { role: string } }).data.role).toBe("AGGREGATOR_MANAGEMENT");
    const bodies: unknown[] = [];
    for (const attempt of [
      { username: "demo-aggregator", password: "nope" },
      { username: "nobody", password: "demo-password" },
      { username: "demo-admin", password: "demo-password" },
    ]) {
      const response = await post(attempt);
      expect(response.status).toBe(401);
      bodies.push(await response.json());
    }
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[2]).toEqual(bodies[0]);
  });

  it("failure injection hits a valid, authorised request once", async () => {
    signIn();
    db.dropNextResponse = true;
    await expect(getVolume({ page: 1, limit: 20 })).rejects.toMatchObject({ kind: "network" });
    await expect(getVolume({ page: 1, limit: 20 })).resolves.toBeDefined();
    db.failNextAggregate = 500;
    await expect(getQuality({ page: 1, limit: 20 })).rejects.toMatchObject({ status: 500 });
    await expect(getQuality({ page: 1, limit: 20 })).resolves.toBeDefined();
  });

  it("the mock session length defaults to 10 minutes and honours VITE_MOCK_SESSION_SECONDS", async () => {
    expect(AGGREGATOR_SESSION_MS).toBe(600_000);
    const response = await fetch("http://api.test/api/v1/auth/aggregator/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "demo-aggregator", password: "demo-password" }),
    });
    const { data } = (await response.json()) as { data: { expiresAt: string } };
    const left = Date.parse(data.expiresAt) - Date.now();
    expect(left).toBeGreaterThan(590_000);
    expect(left).toBeLessThanOrEqual(600_000);

    vi.stubEnv("VITE_MOCK_SESSION_SECONDS", "10");
    vi.resetModules();
    const short = await import("./aggregateMocks");
    expect(short.AGGREGATOR_SESSION_MS).toBe(10_000);
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});
