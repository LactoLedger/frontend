import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "../../mocks/mockDb";
import { server } from "../../mocks/server";
import { currentLocation, renderApp, seedAggregatorSession } from "../../test/renderApp";

const PATHS = ["volume", "quality", "payouts"] as const;
type Kind = (typeof PATHS)[number];

interface Query {
  from: string | null;
  to: string | null;
  page: number;
  limit: number;
}
interface Center {
  id: string;
  name: string;
  vol: number;
  fat: number | null;
}
interface Report {
  total: number;
  totalPages: number;
  volumeTotal: number;
  centers: Center[];
}

const meta = (r: Report, q: Query) => ({ total: r.total, page: q.page, limit: q.limit, totalPages: r.totalPages });
const period = (q: Query) => ({ from: q.from ?? "2026-11-01", to: q.to ?? "2026-11-30" });
const row = (c: Center) => ({ collectionCenterId: c.id, name: c.name, region: "Central" });

function body(kind: Kind, r: Report, q: Query) {
  const common = { period: period(q) };
  if (kind === "volume") {
    return { ...common, totalVolumeLiters: r.volumeTotal, centers: r.centers.map((c) => ({ ...row(c), totalVolumeLiters: c.vol })) };
  }
  if (kind === "quality") {
    return {
      ...common,
      averageFatPercent: 4.1,
      averageSnfPercent: 8.4,
      centers: r.centers.map((c) => ({ ...row(c), averageFatPercent: c.fat, averageSnfPercent: c.fat })),
    };
  }
  return {
    ...common,
    earnedAmount: 10,
    paidAmount: 5,
    reversedAmount: 1,
    centers: r.centers.map((c) => ({ ...row(c), earnedAmount: c.vol, paidAmount: 0, reversedAmount: 0 })),
  };
}

function readQuery(request: Request): Query {
  const p = new URL(request.url).searchParams;
  return { from: p.get("from"), to: p.get("to"), page: Number(p.get("page")), limit: Number(p.get("limit")) };
}

function reportHandlers(make: (q: Query, kind: Kind) => Report | Promise<Report>) {
  return PATHS.map((kind) =>
    http.get(`*/api/v1/aggregate/${kind}`, async ({ request }) => {
      const q = readQuery(request);
      const r = await make(q, kind);
      return HttpResponse.json({ success: true, data: body(kind, r, q), error: null, meta: meta(r, q) });
    }),
  );
}

const ONE: Center = { id: "id-secret-1", name: "Alpha Center", vol: 10, fat: 4 };

function recordRequests() {
  const seen: URL[] = [];
  server.events.on("request:start", ({ request }) => {
    const url = new URL(request.url);
    if (url.pathname.includes("/aggregate/")) seen.push(url);
  });
  return seen;
}

function setOnline(value: boolean) {
  Object.defineProperty(navigator, "onLine", { configurable: true, value });
  act(() => {
    window.dispatchEvent(new Event(value ? "online" : "offline"));
  });
}

afterEach(() => {
  server.events.removeAllListeners();
  setOnline(true);
});

async function openDashboard() {
  seedAggregatorSession();
  renderApp("/aggregator/dashboard");
  await screen.findByRole("table");
}

const card = (label: string) => screen.getByText(label, { selector: "dt" }).closest("div") as HTMLElement;
const bodyRows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);

describe("Aggregator dashboard (REQ-FUNC-AUTH.4)", () => {
  it("shows the KPI figures padded to two places, with no abbreviations or currency", async () => {
    await openDashboard();
    expect(card("Total volume (litres)")).toHaveTextContent("4461.50");
    expect(card("Average Fat% / SNF%")).toHaveTextContent("Fat 4.12");
    expect(card("Average Fat% / SNF%")).toHaveTextContent("SNF 8.44");
    expect(card("Payout earned")).toHaveTextContent("223075.00");
    expect(card("Disbursed")).toHaveTextContent("140500.00");
    expect(card("Disbursed")).toHaveTextContent("Reversed: 1750.50");
    const main = screen.getByRole("main");
    expect(main).not.toHaveTextContent(/\d[KM]\b|LKR|Rs\.?|\$/);
    expect(screen.getByText(/1 .* to .* \(UTC days\)/)).toBeInTheDocument();
  });

  it("lists the Centers in name-then-id order; the tie-break pair differs only by position", async () => {
    await openDashboard();
    const rows = bodyRows();
    expect(rows.map((r) => within(r).getByRole("rowheader").textContent)).toEqual([
      "Ambewela Collection Center",
      "Kandy Hills",
      "Kandy Hills",
      "Matale Dairy Point",
      "Nuwara Eliya Chilling Center",
      "Quiet Valley Center",
    ]);
    expect(within(rows[1]).getAllByRole("cell")[1]).toHaveTextContent("980.25");
    expect(within(rows[2]).getAllByRole("cell")[1]).toHaveTextContent("300.00");
    expect(within(screen.getByRole("table")).getByText("6 Collection Centers")).toBeInTheDocument();
  });

  it("shows 0.00 and an en dash with hidden text for the Center without activity", async () => {
    await openDashboard();
    const quiet = bodyRows().at(-1) as HTMLElement;
    const cells = within(quiet).getAllByRole("cell");
    expect(cells[1]).toHaveTextContent("0.00");
    expect(cells[2]).toHaveTextContent("–");
    expect(cells[2]).toHaveTextContent("No Intakes in this period");
    expect(cells[3]).toHaveTextContent("No Intakes in this period");
  });

  it("never puts a collectionCenterId in the DOM (text, attributes, data-*)", async () => {
    await openDashboard();
    expect(document.body.innerHTML).not.toMatch(/mock-agg-center|collectionCenterId/i);
  });

  it("draws bars as hidden decoration, with the name and value as visible text", async () => {
    await openDashboard();
    const list = within(screen.getByRole("region", { name: /Volume by Collection Center/ }));
    expect(list.getAllByRole("listitem")).toHaveLength(6);
    expect(list.getAllByRole("listitem")[0]).toHaveTextContent("Ambewela Collection Center");
    expect(list.getAllByRole("listitem")[0]).toHaveTextContent("1250.50 L");
    const bars = document.querySelectorAll('[aria-hidden="true"] > div');
    expect(bars.length).toBeGreaterThan(0);
  });

  it("a period change refetches all three endpoints with exactly from/to/page/limit and returns to page 1", async () => {
    server.use(
      ...reportHandlers((q) => ({ total: 3, totalPages: 3, volumeTotal: 30, centers: [{ ...ONE, name: `Center page ${q.page}` }] })),
    );
    const seen = recordRequests();
    const user = userEvent.setup();
    await openDashboard();
    expect(seen.map((u) => u.pathname.split("/").pop()).sort()).toEqual(["payouts", "quality", "volume"]);
    for (const url of seen) expect([...url.searchParams.keys()].sort()).toEqual(["limit", "page"]);

    await user.click(screen.getByRole("button", { name: "Next" }));
    await screen.findAllByText("Center page 2");
    expect(seen.at(-1)?.searchParams.get("page")).toBe("2");

    seen.length = 0;
    await user.selectOptions(screen.getByLabelText("Period"), "last-month");
    await screen.findAllByText("Center page 1");
    expect(seen).toHaveLength(3);
    for (const url of seen) {
      expect([...url.searchParams.keys()].sort()).toEqual(["from", "limit", "page", "to"]);
      expect(url.searchParams.get("page")).toBe("1");
      expect(url.searchParams.get("limit")).toBe("20");
    }
    const [first] = seen;
    expect(new Set(seen.map((u) => u.search)).size).toBe(1);
    expect(first.searchParams.get("from")).toMatch(/^\d{4}-\d{2}-01$/);
  });

  it("a page-size change sends the new limit and returns to page 1", async () => {
    server.use(...reportHandlers((q) => ({ total: 3, totalPages: 3, volumeTotal: 30, centers: [{ ...ONE, name: `Center page ${q.page}` }] })));
    const seen = recordRequests();
    const user = userEvent.setup();
    await openDashboard();
    await user.click(screen.getByRole("button", { name: "Next" }));
    await screen.findAllByText("Center page 2");
    seen.length = 0;
    await user.selectOptions(screen.getByLabelText("Per page"), "50");
    await screen.findAllByText("Center page 1");
    for (const url of seen) {
      expect(url.searchParams.get("limit")).toBe("50");
      expect(url.searchParams.get("page")).toBe("1");
    }
  });

  it("an empty period shows the message and still lists the Centers", async () => {
    server.use(...reportHandlers(() => ({ total: 1, totalPages: 1, volumeTotal: 0, centers: [{ ...ONE, vol: 0, fat: null }] })));
    await openDashboard();
    expect(screen.getByText("No milk was recorded in this period.")).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "Alpha Center" })).toBeInTheDocument();
  });

  it("shows a message when no Collection Centers are registered", async () => {
    server.use(...reportHandlers(() => ({ total: 0, totalPages: 0, volumeTotal: 0, centers: [] })));
    seedAggregatorSession();
    renderApp("/aggregator/dashboard");
    expect(await screen.findByText("No Collection Centers are registered yet.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("shows the offline notice and keeps the data", async () => {
    await openDashboard();
    setOnline(false);
    expect(screen.getByText(/You are offline/)).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("shows a loading status, then the data", async () => {
    seedAggregatorSession();
    renderApp("/aggregator/dashboard");
    expect(await screen.findByText(/Loading the network overview/)).toHaveAttribute("role", "status");
    await screen.findByRole("table");
    expect(screen.queryByText(/Loading the network overview/)).not.toBeInTheDocument();
  });

  it("shows an error with Try again, never the server text, and Try again loads the data", async () => {
    db.failNextAggregate = 500;
    seedAggregatorSession();
    renderApp("/aggregator/dashboard");
    const alert = await screen.findByText(/Could not load the network overview/);
    expect(alert).toHaveTextContent("Could not load the network overview.");
    expect(alert).not.toHaveTextContent("Internal error");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("table");
    expect(screen.queryByText(/Could not load the network overview/)).not.toBeInTheDocument();
  });

  it("a later error keeps the old rows on screen", async () => {
    const user = userEvent.setup();
    await openDashboard();
    db.failNextAggregate = 500;
    await user.selectOptions(screen.getByLabelText("Period"), "last-month");
    await screen.findByText(/Could not load the network overview/);
    expect(screen.getAllByRole("rowheader", { name: "Kandy Hills" })).toHaveLength(2);
  });

  it("shows the mismatch message instead of mixed rows", async () => {
    server.use(
      http.get("*/api/v1/aggregate/quality", ({ request }) => {
        const q = readQuery(request);
        const r: Report = { total: 1, totalPages: 1, volumeTotal: 1, centers: [{ ...ONE, id: "other-id" }] };
        return HttpResponse.json({ success: true, data: body("quality", r, q), error: null, meta: meta(r, q) });
      }),
    );
    seedAggregatorSession();
    renderApp("/aggregator/dashboard");
    expect(await screen.findByText("The figures could not be matched. Please try again.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("an initial 403 goes to /403", async () => {
    server.use(http.get("*/api/v1/aggregate/volume", () => HttpResponse.json({ success: false, data: null, error: "no", meta: null }, { status: 403 })));
    seedAggregatorSession();
    renderApp("/aggregator/dashboard");
    await screen.findByRole("heading", { name: "Access denied" });
    expect(currentLocation()).toBe("/403");
  });

  it("a 401 ends the session and returns to the Aggregator login with the notice", async () => {
    server.use(http.get("*/api/v1/aggregate/payouts", () => HttpResponse.json({ success: false, data: null, error: "x", meta: null }, { status: 401 })));
    seedAggregatorSession();
    renderApp("/aggregator/dashboard");
    expect(await screen.findByText("Your session has ended. Please sign in again.")).toBeInTheDocument();
    await waitFor(() => expect(currentLocation()).toBe("/aggregator/login"));
  });

  it("ignores a stale response that arrives after a newer one", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      ...reportHandlers(async (q) => {
        if (q.from === null) await gate; // "This month" is slow
        return { total: 1, totalPages: 1, volumeTotal: 1, centers: [{ ...ONE, name: q.from === null ? "Stale Center" : "Fresh Center" }] };
      }),
    );
    const user = userEvent.setup();
    seedAggregatorSession();
    renderApp("/aggregator/dashboard");
    await user.selectOptions(await screen.findByLabelText("Period"), "last-month");
    await screen.findAllByText("Fresh Center");
    release();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.getAllByText("Fresh Center").length).toBeGreaterThan(0);
    expect(screen.queryByText("Stale Center")).not.toBeInTheDocument();
  });

  it("aborts the requests on unmount without a state-update warning", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let aborted = false;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get("*/api/v1/aggregate/volume", async ({ request }) => {
        request.signal.addEventListener("abort", () => {
          aborted = true;
        });
        await gate;
        return HttpResponse.error();
      }),
    );
    seedAggregatorSession();
    const view = renderApp("/aggregator/dashboard");
    await screen.findByText(/Loading the network overview/);
    view.unmount();
    await waitFor(() => expect(aborted).toBe(true));
    release();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it("is read-only: no form, link or text input; the only controls are the two selects and the buttons", async () => {
    await openDashboard();
    const main = screen.getByRole("main");
    expect(document.querySelector("form, a, textarea, input")).toBeNull();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.getAllByRole("combobox").map((c) => (c as HTMLSelectElement).labels?.[0]?.textContent)).toEqual([
      "Period",
      expect.stringContaining("Per page"),
    ]);
    const names = screen.getAllByRole("button").map((b) => b.textContent);
    expect(names.sort()).toEqual(["Next", "Previous", "Sign out"]);
    expect(main.querySelectorAll("tr[onclick], td[onclick], li[onclick]")).toHaveLength(0);
  });

  it("an error over an earlier report says the previous figures are shown; without a report it does not", async () => {
    db.failNextAggregate = 500;
    seedAggregatorSession();
    renderApp("/aggregator/dashboard");
    await screen.findByText(/Could not load the network overview/);
    expect(screen.queryByText("Showing the previous figures.")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("table");
    expect(screen.queryByText("Showing the previous figures.")).not.toBeInTheDocument();

    db.failNextAggregate = 500;
    await userEvent.selectOptions(screen.getByLabelText("Period"), "last-month");
    expect(await screen.findByText("Showing the previous figures.")).toBeInTheDocument();
    expect(screen.getAllByRole("rowheader", { name: "Kandy Hills" })).toHaveLength(2);
  });

  it("the table caption is singular for one Collection Center", async () => {
    server.use(...reportHandlers(() => ({ total: 1, totalPages: 1, volumeTotal: 10, centers: [ONE] })));
    await openDashboard();
    expect(within(screen.getByRole("table")).getByText("1 Collection Center")).toBeInTheDocument();
  });
});
