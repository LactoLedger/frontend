import { screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MOCK_FARMERS } from "../../mocks/handlers";
import { db, disbursementId } from "../../mocks/mockDb";
import { server } from "../../mocks/server";
import { currentLocation } from "../../test/renderApp";
import { openDisbursements, recordRequests, setOnline } from "./testUtils";

const LIST = "*/api/v1/disbursements";
let recorder: ReturnType<typeof recordRequests>;
beforeEach(() => {
  recorder = recordRequests();
});
afterEach(() => {
  recorder.stop();
  setOnline(true);
});

const listRequests = () =>
  recorder.seen
    .filter((r) => r.method === "GET" && new URL(r.url).pathname === "/api/v1/disbursements")
    .map((r) => new URL(r.url));

const envelope = (data: unknown[], page = 1, totalPages = 1, total = data.length, limit = 20) =>
  HttpResponse.json({ success: true, data, error: null, meta: { total, page, limit, totalPages } });

const listReady = () => screen.findAllByRole("button", { name: /View details of Disbursement/ });
const cardButtons = () => screen.queryAllByRole("button", { name: /View details of Disbursement/ });
const card = (shortId: string) => screen.getByRole("button", { name: `View details of Disbursement ${shortId}` }).closest("li") as HTMLElement;

describe("Disbursement list (REQ-NF-PERF-1.4, E.4)", () => {
  it("shows every status as text plus an icon, newest first, each Disbursement as a card", async () => {
    await openDisbursements();
    await listReady();
    for (const label of ["Proof of Payment needed", "Checking proof", "Confirmed", "Disputed", "Flagged"]) {
      expect(screen.getAllByText(label, { selector: "span" }).length).toBeGreaterThan(0);
    }
    const cards = cardButtons().map((b) => b.closest("li") as HTMLElement);
    expect(cards).toHaveLength(7);
    expect(within(cards[0]).getByRole("button", { name: /View details of Disbursement 00000007/ })).toBeInTheDocument(); // newest first
    expect(within(cards[6]).getByRole("button", { name: /View details of Disbursement 00000001/ })).toBeInTheDocument();
    // the chip carries a symbol as well as the words (never colour alone)
    expect(within(card("00000004")).getByText("Disputed").textContent).toMatch(/▲/);
  });

  it("shows amounts and balances exactly as received (a string stays a string, no currency)", async () => {
    await openDisbursements();
    await listReady();
    expect(within(card("00000001")).getByText("800.50")).toBeInTheDocument(); // string
    expect(within(card("00000002")).getByText("450")).toBeInTheDocument(); // number
    expect(within(card("00000003")).getByText("1500.00")).toBeInTheDocument();
    expect(screen.queryByText(/Rs|LKR|\$|USD/)).not.toBeInTheDocument();
    const c = card("00000001");
    expect(within(c).getByText("Cash")).toBeInTheDocument();
    expect(within(c).getByText("2026-02-10")).toBeInTheDocument();
    expect(within(c).getByText("Monthly")).toBeInTheDocument();
  });

  it("shows the Farmer's full mobile number from the saved list, with a fallback", async () => {
    await openDisbursements();
    await listReady();
    await waitFor(() => expect(within(card("00000003")).getByText(`Farmer ${MOCK_FARMERS[0].mobileNumber}`)).toBeInTheDocument());
  });

  it("falls back to 'Farmer not in the saved list'", async () => {
    server.use(http.get("*/api/v1/farmers", () => envelope([])));
    await openDisbursements("COLLECTION_CENTER_ADMIN", "/disbursements", { cacheFarmers: false });
    await listReady();
    expect(within(card("00000003")).getByText("Farmer not in the saved list")).toBeInTheDocument();
  });

  it("links a Reversal and its original in both directions", async () => {
    await openDisbursements();
    await listReady();
    expect(within(card("00000007")).getByText("Reverses 00000006")).toBeInTheDocument();
    expect(within(card("00000006")).getByText("Reversed by 00000007")).toBeInTheDocument();
    expect(within(card("00000003")).queryByText(/Reverses|Reversed by/)).not.toBeInTheDocument();
  });

  it("sends only page and limit by default and NO Collection Center id anywhere (Invariant 8)", async () => {
    await openDisbursements();
    await listReady();
    const requests = listRequests();
    expect(requests).toHaveLength(1);
    expect([...requests[0].searchParams.keys()].sort()).toEqual(["limit", "page"]);
    for (const request of recorder.seen) {
      expect(request.url).not.toContain("mock-center-1");
      expect(request.url.toLowerCase()).not.toContain("collectioncenter");
    }
  });

  it("uses the pagination meta from the envelope and requests the next page", async () => {
    server.use(
      http.get(LIST, ({ request }) => {
        const page = Number(new URL(request.url).searchParams.get("page"));
        const record = (n: number) => ({ ...db.disbursements[0], disbursementId: disbursementId(60 + n) });
        return page === 2 ? envelope([record(3)], 2, 3, 45) : envelope([record(1), record(2)], 1, 3, 45);
      }),
    );
    const { user } = await openList();
    expect(await screen.findByText("Page 1 of 3")).toBeInTheDocument();
    expect(screen.getByText("45 in total")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Page 2 of 3")).toBeInTheDocument();
    expect(listRequests().at(-1)?.searchParams.get("page")).toBe("2");
    expect(currentLocation()).toContain("page=2");
    await user.selectOptions(screen.getByLabelText("Per page"), "50");
    await waitFor(() => expect(listRequests().at(-1)?.searchParams.get("limit")).toBe("50"));
    expect(listRequests().at(-1)?.searchParams.get("page")).toBe("1");
  });

  async function openList(path = "/disbursements") {
    const user = await openDisbursements("COLLECTION_CENTER_ADMIN", path);
    return { user };
  }

  it("filters by status and keeps the choice in the URL", async () => {
    const { user } = await openList();
    await listReady();
    await user.selectOptions(screen.getByLabelText("Show"), "Confirmed");
    await waitFor(() => expect(listRequests().at(-1)?.searchParams.get("status")).toBe("CONFIRMED"));
    await waitFor(() => expect(cardButtons()).toHaveLength(2)); // records 3 and 7
    expect(currentLocation()).toContain("status=CONFIRMED");
    expect(currentLocation()).toContain("page=1");
    expect(screen.queryByText("Checking proof", { selector: "span" })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Show"), "All");
    await waitFor(() => expect(cardButtons()).toHaveLength(7));
    expect(currentLocation()).not.toContain("status=");
  });

  it("filters by Farmer from the URL, can clear it, and can set it from the picker", async () => {
    const farmerId = db.disbursements[5].farmerId; // records 6 and 7
    const { user } = await openList(`/disbursements?farmer=${farmerId}`);
    await waitFor(() => expect(cardButtons()).toHaveLength(2));
    expect(listRequests().at(-1)?.searchParams.get("farmerId")).toBe(farmerId);

    await user.click(screen.getByRole("button", { name: "Clear Farmer filter" }));
    await waitFor(() => expect(cardButtons()).toHaveLength(7));
    expect(currentLocation()).not.toContain("farmer=");

    const combobox = screen.getByLabelText(/Farmer filter/);
    await user.type(combobox, MOCK_FARMERS[0].mobileNumber);
    await user.click(await screen.findByRole("option", { name: new RegExp(MOCK_FARMERS[0].mobileNumber) }));
    await waitFor(() => expect(cardButtons()).toHaveLength(1)); // record 3
    expect(currentLocation()).toContain(`farmer=${MOCK_FARMERS[0].farmerId}`);
  });

  it("round-trips page, limit, status and farmer through the URL, and ignores an unknown status", async () => {
    const farmerId = db.disbursements[3].farmerId;
    await openList(`/disbursements?page=2&limit=50&status=DISPUTED&farmer=${farmerId}`);
    await waitFor(() => expect(listRequests().length).toBeGreaterThan(0));
    const params = listRequests()[0].searchParams;
    expect(params.get("page")).toBe("2");
    expect(params.get("limit")).toBe("50");
    expect(params.get("status")).toBe("DISPUTED");
    expect(params.get("farmerId")).toBe(farmerId);
  });

  it("ignores an unknown status in the URL", async () => {
    await openList("/disbursements?status=BOGUS");
    await listReady();
    expect(listRequests()[0].searchParams.has("status")).toBe(false);
  });

  it("an initial-load 403 goes to /403", async () => {
    server.use(http.get(LIST, () => HttpResponse.json({ success: false, error: "SECRET" }, { status: 403 })));
    await openList();
    expect(await screen.findByRole("heading", { name: "Access denied" })).toBeInTheDocument();
    expect(screen.queryByText("SECRET")).not.toBeInTheDocument();
  });

  it("shows an inline error with Try again, and an empty state", async () => {
    server.use(http.get(LIST, () => HttpResponse.error()));
    await openList();
    expect(await screen.findByText(/Could not load the Disbursements/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("shows an empty state", async () => {
    server.use(http.get(LIST, () => envelope([])));
    await openList();
    expect(await screen.findByText("There are no Disbursements to show.")).toBeInTheDocument();
  });
});

describe("Disbursement details (D2, D3)", () => {
  it("opens from the card, closes, and keeps the choice in the URL (?d=)", async () => {
    const { user } = { user: await openDisbursements() };
    await listReady();
    await user.click(screen.getByRole("button", { name: "View details of Disbursement 00000003" }));
    const details = await screen.findByRole("region", { name: "Disbursement details" });
    expect(currentLocation()).toContain(`d=${disbursementId(3)}`);
    expect(within(details).getByText("1500.00")).toBeInTheDocument();
    await user.click(within(details).getByRole("button", { name: "Close details" }));
    expect(screen.queryByRole("region", { name: "Disbursement details" })).not.toBeInTheDocument();
    expect(currentLocation()).not.toContain("d=");
  });

  it("shows an inline not-found for an unknown id", async () => {
    await openDisbursements("COLLECTION_CENTER_ADMIN", "/disbursements?d=does-not-exist");
    expect(await screen.findByText("This Disbursement was not found.")).toBeInTheDocument();
  });

  it("fetches a linked record that is not on the loaded page and renders the chain from it", async () => {
    await openDisbursements("COLLECTION_CENTER_ADMIN", `/disbursements?status=CONFIRMED&d=${disbursementId(7)}`);
    const details = await screen.findByRole("region", { name: "Disbursement details" });
    const chain = await within(details).findByRole("list", { name: "Audit chain" });
    await waitFor(() => expect(within(chain).getByText(/Original Disbursement 00000006: 1200, Disputed/)).toBeInTheDocument());
    expect(within(chain).getByText("Dispute reason: Duplicate payment.")).toBeInTheDocument();
    expect(within(chain).getByText(/Reversal 00000007: 1200, Confirmed/)).toBeInTheDocument();
    expect(recorder.seen.some((r) => r.url.endsWith(`/api/v1/disbursements/${disbursementId(6)}`))).toBe(true);
    expect(within(details).getByText("This record reverses 00000006.")).toBeInTheDocument();
  });

  it("opens a record that is not on the page by fetching it", async () => {
    await openDisbursements("COLLECTION_CENTER_ADMIN", `/disbursements?status=INITIATED&d=${disbursementId(3)}`);
    const details = await screen.findByRole("region", { name: "Disbursement details" });
    expect(await within(details).findByText("1500.00")).toBeInTheDocument();
  });

  it("'Show this Farmer's history' sets ?farmer= (the schema does not link correcting Disbursements)", async () => {
    const user = await openDisbursements("COLLECTION_CENTER_ADMIN", `/disbursements?d=${disbursementId(3)}`);
    const details = await screen.findByRole("region", { name: "Disbursement details" });
    await user.click(await within(details).findByRole("button", { name: "Show this Farmer's history" }));
    await waitFor(() => expect(currentLocation()).toContain(`farmer=${db.disbursements[2].farmerId}`));
    await waitFor(() => expect(cardButtons()).toHaveLength(1));
  });

  it("Staff see the list and the details read-only, with no forms", async () => {
    await openDisbursements("COLLECTION_CENTER_STAFF", `/disbursements?d=${disbursementId(4)}`);
    const details = await screen.findByRole("region", { name: "Disbursement details" });
    expect(await within(details).findByText("Only a Collection Center Admin can change a Disbursement")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New Disbursement" })).not.toBeInTheDocument();
    expect(within(details).queryByRole("button", { name: /Create Reversal|Flag|Upload/ })).not.toBeInTheDocument();
    expect(cardButtons().length).toBe(7);
  });

  it("offline: the loaded data stays visible and the actions are disabled", async () => {
    const user = await openDisbursements("COLLECTION_CENTER_ADMIN", `/disbursements?d=${disbursementId(3)}`);
    const details = await screen.findByRole("region", { name: "Disbursement details" });
    await user.click(await within(details).findByRole("button", { name: "Flag this Disbursement" }));
    setOnline(false);
    expect(screen.getByText(/You are offline/)).toBeInTheDocument();
    expect(within(details).getByRole("button", { name: "Flag this Disbursement", expanded: true })).toBeInTheDocument();
    const flagForm = within(details).getByRole("region", { name: "Flag this Disbursement" });
    expect(within(flagForm).getByRole("button", { name: "Flag this Disbursement" })).toBeDisabled();
    expect(cardButtons().length).toBe(7);
  });
});
