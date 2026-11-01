import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../../mocks/mockDb";
import { server } from "../../mocks/server";
import { currentLocation, renderApp, seedAggregatorSession } from "../../test/renderApp";
import {
  ALLOWED_CONTROL_NAMES,
  TABBABLE_SELECTOR,
  nameOf,
  networkViolations,
  readOnlyViolations,
} from "../../test/readOnlyGuard";
import type { SeenRequest } from "../../test/readOnlyGuard";

// REQ-FUNC-AUTH.4 Gherkin: "no edit/create/delete affordance exists anywhere on the page". That a
// Collection-Center-scoped write is rejected 403 is proven server side; here the client cannot even
// attempt one. Every state is checked on the RENDERED page, inside the shell.

const TOKEN = "mock-aggregator-token";
const requests: SeenRequest[] = [];

beforeEach(() => {
  requests.length = 0;
  server.events.on("request:start", ({ request }) => {
    if (new URL(request.url).pathname.startsWith("/api/")) {
      requests.push({
        method: request.method,
        url: request.url,
        body: null,
        authorization: request.headers.get("authorization"),
      });
    }
  });
});

afterEach(() => {
  server.events.removeAllListeners();
  vi.useRealTimers();
});

const main = () => screen.getByRole("main");

function tabbables(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR));
}

/** All six rules for whatever is on screen right now. */
async function expectReadOnly() {
  // 1 and 2 and 3: no forbidden element; every control is on the allow-list and has no write verb.
  expect(readOnlyViolations(document.body)).toEqual([]);

  // 4: Tab from the top visits exactly the tabbable controls, in DOM order, all allow-listed.
  const user = userEvent.setup();
  (document.activeElement as HTMLElement | null)?.blur();
  const expected = tabbables();
  const visited: HTMLElement[] = [];
  for (let step = 0; step < expected.length; step += 1) {
    await user.tab();
    visited.push(document.activeElement as HTMLElement);
  }
  expect(visited).toEqual(expected);
  for (const element of visited) expect(ALLOWED_CONTROL_NAMES as readonly string[]).toContain(nameOf(element));

  // 5: clicking cells, rows, cards and bars fetches nothing and does not navigate.
  const before = requests.length;
  const url = currentLocation();
  const targets = [
    ...Array.from(document.querySelectorAll("td, th, tr")),
    ...Array.from(main().querySelectorAll("dl > div, dt, dd")),
    ...Array.from(main().querySelectorAll("section li, section li div")),
  ];
  for (const element of targets) await user.click(element);
  expect(requests.length).toBe(before);
  expect(currentLocation()).toBe(url);

  // 6: the network discipline for everything seen so far (login excluded: the session is seeded).
  expect(networkViolations(requests, TOKEN)).toEqual([]);
}

async function openLoaded() {
  seedAggregatorSession();
  renderApp("/aggregator/dashboard");
  await screen.findByRole("table");
}

describe("Aggregator read-only guard (REQ-FUNC-AUTH.4)", () => {
  it("the loaded page offers no write affordance", async () => {
    await openLoaded();
    expect(requests.length).toBeGreaterThanOrEqual(3);
    await expectReadOnly();
  });

  it("the loaded page with an error line offers no write affordance", async () => {
    await openLoaded();
    db.failNextAggregate = 500;
    await userEvent.selectOptions(screen.getByLabelText("Period"), "last-month");
    await screen.findByText("Showing the previous figures.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    await expectReadOnly();
  });

  it("the empty page (a period before 2020, through the mock) offers no write affordance", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2020-01-15T12:00:00Z") });
    await openLoaded();
    await userEvent.selectOptions(screen.getByLabelText("Period"), "last-month");
    await screen.findByText("No milk was recorded in this period.");
    await expectReadOnly();
  });

  it("the mismatch notice offers no write affordance", async () => {
    server.use(
      http.get("*/api/v1/aggregate/quality", () =>
        HttpResponse.json({
          success: true,
          data: { period: { from: "2026-11-01", to: "2026-11-30" }, averageFatPercent: 1, averageSnfPercent: 1, centers: [] },
          error: null,
          meta: { total: 0, page: 1, limit: 20, totalPages: 0 },
        }),
      ),
    );
    seedAggregatorSession();
    renderApp("/aggregator/dashboard");
    await screen.findByText("The figures could not be matched. Please try again.");
    await expectReadOnly();
  });

  it("the loading page offers no write affordance", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get("*/api/v1/aggregate/volume", async () => {
        await gate;
        return HttpResponse.error();
      }),
    );
    seedAggregatorSession();
    renderApp("/aggregator/dashboard");
    await screen.findByText(/Loading the network overview/);
    await expectReadOnly();
    release();
    await waitFor(() => expect(screen.queryByText(/Loading the network overview/)).not.toBeInTheDocument());
  });

  it("the allow-list is exactly the controls present on the loaded page", async () => {
    await openLoaded();
    const names = Array.from(document.querySelectorAll("button, select")).map((element) => nameOf(element));
    expect(names.sort()).toEqual(["Next", "Per page", "Period", "Previous", "Sign out"].sort());
    expect(within(main()).queryAllByRole("link")).toHaveLength(0);
  });

  it("the guard fails on a fixture with a Delete button, a link and an input", () => {
    render(
      <div>
        <button type="button">Delete</button>
        <button type="button">Export CSV</button>
        <a href="/farmers">Farmers</a>
        <input aria-label="Search" />
        <div role="button" tabIndex={0}>
          Save changes
        </div>
      </div>,
    );
    const found = readOnlyViolations(document.body).join("\n");
    expect(found).toMatch(/forbidden element: a "Farmers"/);
    expect(found).toMatch(/forbidden element: input "Search"/);
    expect(found).toMatch(/control not in the allow-list: button "Delete"/);
    expect(found).toMatch(/control named with a write verb: button "Delete"/);
    expect(found).toMatch(/write verb: button "Export CSV"/);
    expect(found).toMatch(/write verb: div "Save changes"/);
  });

  it("the network rules fail on a fixture (POST, a Farmer id, a wrong token, a wrong path)", () => {
    const base = { body: null, authorization: `Bearer ${TOKEN}` };
    const found = networkViolations(
      [
        { ...base, method: "POST", url: "http://x/api/v1/aggregate/volume" },
        { ...base, method: "GET", url: "http://x/api/v1/aggregate/volume?farmerId=1" },
        { ...base, method: "GET", url: "http://x/api/v1/farmers?page=1" },
        { ...base, method: "GET", url: "http://x/api/v1/aggregate/quality", authorization: "Bearer mock-token" },
      ],
      TOKEN,
    );
    expect(found).toEqual(
      expect.arrayContaining(["POST /api/v1/aggregate/volume", "query key farmerId", "id in /api/v1/aggregate/volume", "path /api/v1/farmers", "Authorization of /api/v1/aggregate/quality"]),
    );
    expect(networkViolations([{ ...base, method: "GET", url: "http://x/api/v1/aggregate/payouts?from=2026-01-01&to=2026-01-31&page=1&limit=20" }], TOKEN)).toEqual([]);
  });
});
