import { act, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { getPortalToken } from "../../../auth/portalSession";
import { server } from "../../../mocks/server";
import { currentLocation, renderApp, seedPortalSession } from "../../../test/renderApp";

const RECEIPTS = "*/api/v1/portal/receipts";
const envelope = (data: unknown, meta: unknown = null) =>
  HttpResponse.json({ success: true, data, error: null, meta });

const receipt = (over: Record<string, unknown> = {}) => ({
  intakeId: "INTAKE-ID-SENTINEL",
  volumeLiters: 12.5,
  lrClr: 28.5,
  fatPercent: 4.2,
  snfPercent: 8.5,
  accumulatedLedgerBalance: 1250,
  deliveryTimestamp: "2026-07-30T06:52:12",
  ...over,
});
const meta = { total: 2, page: 1, limit: 20, totalPages: 1 };

const findItems = async () => {
  await screen.findByRole("main");
  return within(screen.getByRole("main")).findAllByRole("listitem");
};

function setOnline(value: boolean) {
  Object.defineProperty(navigator, "onLine", { configurable: true, value });
  act(() => {
    window.dispatchEvent(new Event(value ? "online" : "offline"));
  });
}
afterEach(() => setOnline(true));

describe("Farmer Portal receipts (REQ-FUNC-PORTAL.2)", () => {
  it("lists receipts with two-decimal text for the number and string forms and the LR label", async () => {
    server.use(
      http.get(RECEIPTS, () =>
        envelope(
          [receipt(), receipt({ intakeId: "b", volumeLiters: "12.50", accumulatedLedgerBalance: "1250.00" })],
          meta,
        ),
      ),
    );
    seedPortalSession();
    renderApp("/portal/receipts");
    const items = await findItems();
    expect(items).toHaveLength(2);
    for (const item of items) {
      expect(within(item).getByText("LR")).toBeInTheDocument();
      expect(within(item).queryByText("CLR")).not.toBeInTheDocument();
      expect(item.textContent).toContain("12.50");
      expect(item.textContent).toContain("1250.00");
      expect(item.textContent).toContain("28.50");
    }
  });

  it("reads the zone-less and the Z form as the same instant", async () => {
    server.use(
      http.get(RECEIPTS, () =>
        envelope([receipt(), receipt({ intakeId: "b", deliveryTimestamp: "2026-07-30T06:52:12Z" })], meta),
      ),
    );
    seedPortalSession();
    renderApp("/portal/receipts");
    await findItems();
    const times = document.querySelectorAll("time");
    expect(times).toHaveLength(2);
    expect(times[0].getAttribute("datetime")).toBe("2026-07-30T06:52:12Z");
    expect(times[1].getAttribute("datetime")).toBe("2026-07-30T06:52:12Z");
    expect(times[0].textContent).toBe(times[1].textContent);
  });

  it("never renders the mobile number or the intakeId", async () => {
    server.use(http.get(RECEIPTS, () => envelope([receipt()], meta)));
    seedPortalSession();
    renderApp("/portal/receipts");
    await findItems();
    const text = document.body.textContent ?? "";
    expect(text).not.toContain("INTAKE-ID-SENTINEL");
    expect(text).not.toContain("0771000001");
  });

  it("sends only page and limit and the portal token, and asks for the page in the URL", async () => {
    const seen: { search: URLSearchParams; auth: string | null }[] = [];
    server.use(
      http.get(RECEIPTS, ({ request }) => {
        seen.push({ search: new URL(request.url).searchParams, auth: request.headers.get("Authorization") });
        return envelope([receipt()], { total: 43, page: 2, limit: 20, totalPages: 3 });
      }),
    );
    seedPortalSession();
    renderApp("/portal/receipts?page=2&limit=20");
    await screen.findByText("Page 2 of 3");
    expect([...seen[0].search.keys()].sort()).toEqual(["limit", "page"]);
    expect(seen[0].search.get("page")).toBe("2");
    expect(seen[0].auth).toBe("Bearer mock-farmer-token-1");
  });

  it("pages through the mock list with Next and Previous", async () => {
    seedPortalSession();
    renderApp("/portal/receipts");
    await screen.findByText("Page 1 of 3");
    expect(within(screen.getByRole("main")).getAllByRole("listitem")).toHaveLength(20);
    screen.getByRole("button", { name: "Next" }).click();
    await screen.findByText("Page 2 of 3");
  });

  it("a Farmer without receipts sees the empty state", async () => {
    seedPortalSession(60 * 60 * 1000, "mock-farmer-token-2");
    renderApp("/portal/receipts");
    expect(await screen.findByText(/You have no receipts yet\./)).toBeInTheDocument();
    expect(within(screen.getByRole("main")).queryAllByRole("listitem")).toHaveLength(0);
  });

  it("shows an error and loads again on Try again", async () => {
    let failing = true;
    server.use(
      http.get(RECEIPTS, () =>
        failing ? HttpResponse.json({ success: false, error: "boom" }, { status: 500 }) : envelope([receipt()], meta),
      ),
    );
    seedPortalSession();
    renderApp("/portal/receipts");
    expect(await screen.findByText(/Could not load your receipts\./)).toBeInTheDocument();
    failing = false;
    screen.getByRole("button", { name: "Try again" }).click();
    expect(await findItems()).toHaveLength(1);
  });

  it("an initial-load 403 goes to /403", async () => {
    server.use(http.get(RECEIPTS, () => HttpResponse.json({ success: false, error: "x" }, { status: 403 })));
    seedPortalSession();
    renderApp("/portal/receipts");
    await screen.findByRole("heading", { name: "Access denied" });
    expect(currentLocation()).toBe("/403");
  });

  it("a 401 ends the session and lands on /portal/login with the expired notice", async () => {
    server.use(http.get(RECEIPTS, () => HttpResponse.json({ success: false, error: "x" }, { status: 401 })));
    seedPortalSession();
    renderApp("/portal/receipts");
    expect(await screen.findByText("Your session has ended. Please sign in again.")).toBeInTheDocument();
    expect(getPortalToken()).toBeNull();
    expect(currentLocation()).toBe("/portal/login");
  });

  it("shows the offline notice and keeps the loaded receipts", async () => {
    seedPortalSession();
    renderApp("/portal/receipts");
    await screen.findByText("Page 1 of 3");
    setOnline(false);
    expect(screen.getByText(/You are offline/)).toBeInTheDocument();
    expect(within(screen.getByRole("main")).getAllByRole("listitem")).toHaveLength(20);
  });

  it("is read-only: the main area has only the pagination controls", async () => {
    seedPortalSession();
    renderApp("/portal/receipts");
    await screen.findByText("Page 1 of 3");
    const main = screen.getByRole("main");
    const buttons = within(main).getAllByRole("button").map((b) => b.textContent);
    expect(buttons).toEqual(["Previous", "Next"]);
    expect(within(main).queryAllByRole("link")).toHaveLength(0);
  });
});
