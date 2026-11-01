// Mocks of the Aggregator Management endpoints (REQ-FUNC-AUTH.4; backend ADR-0016, TBD-38).
// The mock NEVER computes or sums anything: every total below is written by hand and a test checks
// that it equals its rows (exact decimal strings). Fake data only.
import { http, HttpResponse } from "msw";
import { db } from "./mockDb";

// Demo identity exists only here. Never a real account.
export const DEMO_AGGREGATOR = { username: "demo-aggregator", password: "demo-password" };
export const AGGREGATOR_TOKEN = "mock-aggregator-token";
const AGGREGATOR_LOGIN_FAILURE = "Invalid credentials";
const SESSION_MS = 10 * 60 * 1000;

interface FixtureCenter {
  collectionCenterId: string;
  name: string;
  region: string;
  totalVolumeLiters: string;
  averageFatPercent: string | null;
  averageSnfPercent: string | null;
  earnedAmount: string;
  paidAmount: string;
  reversedAmount: string;
}

// Deliberately NOT in name order: the handlers sort by name, then id, like the backend.
// Two Centers share the name "Kandy Hills" to exercise the id tie-break.
export const AGGREGATE_CENTERS: FixtureCenter[] = [
  { collectionCenterId: "mock-agg-center-5", name: "Quiet Valley Center", region: "Uva", totalVolumeLiters: "0.00", averageFatPercent: null, averageSnfPercent: null, earnedAmount: "0.00", paidAmount: "0.00", reversedAmount: "0.00" },
  { collectionCenterId: "mock-agg-center-4", name: "Nuwara Eliya Chilling Center", region: "Central", totalVolumeLiters: "1520.75", averageFatPercent: "3.90", averageSnfPercent: "8.30", earnedAmount: "76037.50", paidAmount: "50000.00", reversedAmount: "250.50" },
  { collectionCenterId: "mock-agg-center-6", name: "Kandy Hills", region: "Central", totalVolumeLiters: "300.00", averageFatPercent: "4.10", averageSnfPercent: "8.45", earnedAmount: "15000.00", paidAmount: "0.00", reversedAmount: "0.00" },
  { collectionCenterId: "mock-agg-center-1", name: "Ambewela Collection Center", region: "Central", totalVolumeLiters: "1250.50", averageFatPercent: "4.20", averageSnfPercent: "8.50", earnedAmount: "62525.00", paidAmount: "40000.00", reversedAmount: "0.00" },
  { collectionCenterId: "mock-agg-center-3", name: "Matale Dairy Point", region: "Central", totalVolumeLiters: "410.00", averageFatPercent: "4.50", averageSnfPercent: "8.60", earnedAmount: "20500.00", paidAmount: "20500.00", reversedAmount: "0.00" },
  { collectionCenterId: "mock-agg-center-2", name: "Kandy Hills", region: "Central", totalVolumeLiters: "980.25", averageFatPercent: "4.00", averageSnfPercent: "8.40", earnedAmount: "49012.50", paidAmount: "30000.00", reversedAmount: "1500.00" },
];

// Hand-written, covering ALL Centers (not just the page). Overall averages are fixed fakes.
export const AGGREGATE_TOTALS = {
  totalVolumeLiters: "4461.50",
  averageFatPercent: "4.12",
  averageSnfPercent: "8.44",
  earnedAmount: "223075.00",
  paidAmount: "140500.00",
  reversedAmount: "1750.50",
};

// A request whose `from` is before this day returns all-zero data (to see the empty state).
const EMPTY_BEFORE = "2020-01-01";
const MAX_RANGE_DAYS = 366;
const ALLOWED_PARAMS = new Set(["from", "to", "page", "limit"]);

const fail = (status: number, error: string) =>
  HttpResponse.json({ success: false, data: null, error, meta: null }, { status });
const invalid = () => fail(400, "Invalid request");

function parseDay(text: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const [year, month, day] = text.split("-").map((part) => Number.parseInt(part, 10));
  const time = Date.UTC(year, month - 1, day);
  return new Date(time).toISOString().slice(0, 10) === text ? time : null;
}

const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);

interface Query {
  from: string;
  to: string;
  page: number;
  limit: number;
}

// STRICT, like the backend: only from, to, page, limit; none repeated; default period = current UTC month.
function readQuery(request: Request): Query | null {
  const params = new URL(request.url).searchParams;
  const seen = new Set<string>();
  for (const key of params.keys()) {
    if (!ALLOWED_PARAMS.has(key) || seen.has(key)) return null;
    seen.add(key);
  }
  const now = new Date();
  const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const monthEnd = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0);
  const fromText = params.get("from");
  const toText = params.get("to");
  const from = fromText === null ? monthStart : parseDay(fromText);
  const to = toText === null ? monthEnd : parseDay(toText);
  if (from === null || to === null || from > to) return null;
  if ((to - from) / 86_400_000 + 1 > MAX_RANGE_DAYS) return null;

  const read = (name: string, fallback: number) => {
    const raw = params.get(name);
    return raw === null ? fallback : /^\d+$/.test(raw) ? Number.parseInt(raw, 10) : Number.NaN;
  };
  const page = read("page", 1);
  const limit = read("limit", 20);
  if (!(page >= 1) || !(limit >= 1 && limit <= 100)) return null;
  return { from: isoDay(from), to: isoDay(to), page, limit };
}

const byNameThenId = (a: FixtureCenter, b: FixtureCenter) =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : a.collectionCenterId < b.collectionCenterId ? -1 : a.collectionCenterId > b.collectionCenterId ? 1 : 0;

const ZERO = "0.00";
const ZERO_CENTER = {
  totalVolumeLiters: ZERO,
  averageFatPercent: null,
  averageSnfPercent: null,
  earnedAmount: ZERO,
  paidAmount: ZERO,
  reversedAmount: ZERO,
};

type Shape = (center: FixtureCenter) => Record<string, unknown>;

function aggregateResponse(
  query: Query,
  totals: Record<string, unknown>,
  zeroTotals: Record<string, unknown>,
  shape: Shape,
) {
  const empty = query.from < EMPTY_BEFORE;
  const sorted = [...AGGREGATE_CENTERS].sort(byNameThenId);
  const start = (query.page - 1) * query.limit;
  const centers = sorted.slice(start, start + query.limit).map((center) =>
    shape(empty ? { ...center, ...ZERO_CENTER } : center),
  );
  return HttpResponse.json({
    success: true,
    data: { period: { from: query.from, to: query.to }, ...(empty ? zeroTotals : totals), centers },
    error: null,
    meta: {
      total: sorted.length,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(sorted.length / query.limit),
    },
  });
}

const identity = (c: FixtureCenter) => ({ collectionCenterId: c.collectionCenterId, name: c.name, region: c.region });

/**
 * `guard` returns an error response for a missing/unknown token (401) or a Staff/Farmer token (403),
 * or null for the Aggregator token.
 */
export function createAggregateHandlers(guard: (request: Request) => Response | null) {
  // Failure injection (like db.dropNextResponse): checked AFTER the guard and the validation.
  function injected(): Response | null {
    if (db.dropNextResponse) {
      db.dropNextResponse = false;
      return HttpResponse.error();
    }
    if (db.failNextAggregate !== null) {
      const status = db.failNextAggregate;
      db.failNextAggregate = null;
      return fail(status, "Internal error");
    }
    return null;
  }

  function route(
    path: string,
    totals: Record<string, unknown>,
    zeroTotals: Record<string, unknown>,
    shape: Shape,
  ) {
    return http.get(path, ({ request }) => {
      const denied = guard(request);
      if (denied) return denied;
      const query = readQuery(request);
      if (query === null) return invalid();
      return injected() ?? aggregateResponse(query, totals, zeroTotals, shape);
    });
  }

  return [
    http.post("*/api/v1/auth/aggregator/login", async ({ request }) => {
      const body = (await request.json().catch(() => null)) as { username?: unknown; password?: unknown } | null;
      if (!body || typeof body.username !== "string" || typeof body.password !== "string") return invalid();
      if (body.username !== DEMO_AGGREGATOR.username || body.password !== DEMO_AGGREGATOR.password) {
        return fail(401, AGGREGATOR_LOGIN_FAILURE);
      }
      return HttpResponse.json({
        success: true,
        data: {
          token: AGGREGATOR_TOKEN,
          tokenType: "Bearer",
          expiresAt: new Date(Date.now() + SESSION_MS).toISOString(),
          role: "AGGREGATOR_MANAGEMENT",
        },
        error: null,
        meta: null,
      });
    }),

    route(
      "*/api/v1/aggregate/volume",
      { totalVolumeLiters: AGGREGATE_TOTALS.totalVolumeLiters },
      { totalVolumeLiters: ZERO },
      (c) => ({ ...identity(c), totalVolumeLiters: c.totalVolumeLiters }),
    ),
    route(
      "*/api/v1/aggregate/quality",
      { averageFatPercent: AGGREGATE_TOTALS.averageFatPercent, averageSnfPercent: AGGREGATE_TOTALS.averageSnfPercent },
      { averageFatPercent: null, averageSnfPercent: null },
      (c) => ({ ...identity(c), averageFatPercent: c.averageFatPercent, averageSnfPercent: c.averageSnfPercent }),
    ),
    route(
      "*/api/v1/aggregate/payouts",
      {
        earnedAmount: AGGREGATE_TOTALS.earnedAmount,
        paidAmount: AGGREGATE_TOTALS.paidAmount,
        reversedAmount: AGGREGATE_TOTALS.reversedAmount,
      },
      { earnedAmount: ZERO, paidAmount: ZERO, reversedAmount: ZERO },
      (c) => ({ ...identity(c), earnedAmount: c.earnedAmount, paidAmount: c.paidAmount, reversedAmount: c.reversedAmount }),
    ),
  ];
}
