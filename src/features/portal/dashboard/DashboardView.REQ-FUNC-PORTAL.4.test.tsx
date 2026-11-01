import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { getPortalToken } from "../../../auth/portalSession";
import { server } from "../../../mocks/server";
import { currentLocation, renderApp, seedPortalSession } from "../../../test/renderApp";

const DASH = "*/api/v1/portal/dashboard";
const envelope = (data: unknown) => HttpResponse.json({ success: true, data, error: null, meta: null });

const month = (m: string) => ({ month: m });
function dashboard(overrides: Record<string, unknown> = {}) {
  return {
    volumeTrend: [
      { ...month("2026-10"), totalVolumeLiters: 12.5 },
      { ...month("2026-11"), totalVolumeLiters: 1250 },
    ],
    qualityTrend: [
      { ...month("2026-10"), averageFatPercent: null, averageSnfPercent: null },
      { ...month("2026-11"), averageFatPercent: 4.2, averageSnfPercent: 8.5 },
    ],
    earningsTrend: [
      { ...month("2026-10"), earnedAmount: 100, paidAmount: 0, reversedAmount: 0 },
      { ...month("2026-11"), earnedAmount: 62500.5, paidAmount: 22000, reversedAmount: 2000.5 },
    ],
    ...overrides,
  };
}

function setOnline(value: boolean) {
  Object.defineProperty(navigator, "onLine", { configurable: true, value });
  act(() => {
    window.dispatchEvent(new Event(value ? "online" : "offline"));
  });
}

afterEach(() => setOnline(true));

const figure = (name: string) => screen.findByRole("figure", { name });
const tableText = async (name: string) =>
  within(await figure(name)).getByRole("table", { hidden: true }).textContent ?? "";

describe("Farmer Portal dashboard (REQ-FUNC-PORTAL.4)", () => {
  it("a Farmer with history sees three charts, each with its numbers table", async () => {
    seedPortalSession();
    renderApp("/portal/dashboard");
    for (const name of [
      "Volume of milk delivered (litres)",
      "Fat % and SNF % (monthly average)",
      "Earned and paid per month",
    ]) {
      const chart = await figure(name);
      expect(within(chart).getByText("Show the numbers")).toBeInTheDocument();
      expect(within(chart).getByRole("table", { hidden: true })).toBeInTheDocument();
    }
    expect(screen.getByText("Months are calendar months in UTC.")).toBeInTheDocument();
    expect(screen.getByText("Your own records only. They are never compared with other Farmers.")).toBeInTheDocument();
  });

  it("shows two decimals for the number form and the string form of the same value", async () => {
    server.use(
      http.get(DASH, () =>
        envelope(
          dashboard({
            volumeTrend: [
              { ...month("2026-10"), totalVolumeLiters: 12.5 },
              { ...month("2026-11"), totalVolumeLiters: "12.50" },
            ],
          }),
        ),
      ),
    );
    seedPortalSession();
    renderApp("/portal/dashboard");
    const text = await tableText("Volume of milk delivered (litres)");
    expect(text).toContain("Oct 202612.50");
    expect(text).toContain("Nov 202612.50");
    const earnings = await tableText("Earned and paid per month");
    expect(earnings).toContain("62500.50");
    expect(earnings).toContain("22000.00");
    expect(earnings).toContain("2000.50");
  });

  it("shows No delivery for a month without an average", async () => {
    seedPortalSession();
    renderApp("/portal/dashboard");
    const text = await tableText("Fat % and SNF % (monthly average)");
    expect(text).toContain("Aug 2026No deliveryNo delivery");
    expect(text).toContain("Oct 20264.008.45");
  });

  it("a Farmer without deliveries sees the single empty card and no chart", async () => {
    seedPortalSession(60 * 60 * 1000, "mock-farmer-token-2");
    renderApp("/portal/dashboard");
    expect(await screen.findByText(/No deliveries yet\. Your trends will appear here/)).toBeInTheDocument();
    expect(screen.queryAllByRole("figure")).toHaveLength(0);
  });

  it("a partly empty response shows the per-chart line", async () => {
    server.use(
      http.get(DASH, () =>
        envelope(
          dashboard({
            volumeTrend: [
              { ...month("2026-10"), totalVolumeLiters: 0 },
              { ...month("2026-11"), totalVolumeLiters: 0 },
            ],
          }),
        ),
      ),
    );
    seedPortalSession();
    renderApp("/portal/dashboard");
    const volume = await figure("Volume of milk delivered (litres)");
    expect(within(volume).getByText("Nothing to show for this period.")).toBeInTheDocument();
    expect(screen.getAllByRole("figure")).toHaveLength(3);
    expect(screen.getAllByText("Nothing to show for this period.")).toHaveLength(1);
  });

  it("sends no query string and the portal token", async () => {
    let seen: { url: string; auth: string | null } | null = null;
    server.use(
      http.get(DASH, ({ request }) => {
        seen = { url: request.url, auth: request.headers.get("Authorization") };
        return envelope(dashboard());
      }),
    );
    seedPortalSession();
    renderApp("/portal/dashboard");
    await figure("Earned and paid per month");
    expect(new URL(seen!.url).search).toBe("");
    expect(seen!.auth).toBe("Bearer mock-farmer-token-1");
  });

  it("offline shows the notice and keeps the loaded data", async () => {
    seedPortalSession();
    renderApp("/portal/dashboard");
    await figure("Earned and paid per month");
    setOnline(false);
    expect(screen.getByText(/You are offline/)).toBeInTheDocument();
    expect(screen.getAllByRole("figure")).toHaveLength(3);
  });

  it("shows an error and loads again on Try again", async () => {
    const user = userEvent.setup();
    let failing = true;
    server.use(
      http.get(DASH, () =>
        failing ? HttpResponse.json({ success: false, error: "boom" }, { status: 500 }) : envelope(dashboard()),
      ),
    );
    seedPortalSession();
    renderApp("/portal/dashboard");
    expect(await screen.findByText(/Could not load your dashboard\./)).toBeInTheDocument();
    failing = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await figure("Earned and paid per month");
    expect(screen.queryByText(/Could not load your dashboard/)).not.toBeInTheDocument();
  });

  it("an initial-load 403 goes to /403", async () => {
    server.use(http.get(DASH, () => HttpResponse.json({ success: false, error: "x" }, { status: 403 })));
    seedPortalSession();
    renderApp("/portal/dashboard");
    await screen.findByRole("heading", { name: "Access denied" });
    expect(currentLocation()).toBe("/403");
  });

  it("a 401 ends the portal session and lands on /portal/login with the expired notice", async () => {
    server.use(http.get(DASH, () => HttpResponse.json({ success: false, error: "x" }, { status: 401 })));
    seedPortalSession();
    renderApp("/portal/dashboard");
    expect(await screen.findByText("Your session has ended. Please sign in again.")).toBeInTheDocument();
    expect(currentLocation()).toBe("/portal/login");
    expect(getPortalToken()).toBeNull();
  });
});
