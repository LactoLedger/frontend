import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { MOCK_FARMERS } from "../../mocks/handlers";
import { db } from "../../mocks/mockDb";
import { server } from "../../mocks/server";
import { renderApp, seedSession } from "../../test/renderApp";
import { farmerCache } from "../farmers/farmerCache";

const INQUIRIES = "*/api/v1/inquiries";
const REPLY = "*/api/v1/inquiries/:id/reply";
const seen: string[] = [];
server.events.on("request:start", ({ request }) => {
  seen.push(`${request.method} ${request.url}`);
});

function setOnline(value: boolean) {
  Object.defineProperty(navigator, "onLine", { configurable: true, value });
  act(() => {
    window.dispatchEvent(new Event(value ? "online" : "offline"));
  });
}
afterEach(() => {
  seen.length = 0;
  setOnline(true);
});

async function open(role = "COLLECTION_CENTER_ADMIN", path = "/inquiries") {
  await seedSession(role);
  renderApp(path);
  return userEvent.setup();
}

const item = (n: number, overrides: Record<string, unknown> = {}) => ({
  inquiryId: `q-${n}`,
  farmerId: MOCK_FARMERS[1].farmerId,
  collectionCenterId: "mock-center-1",
  inquiryText: `Question number ${n}`,
  submissionTimestamp: new Date(Date.UTC(2026, 0, n, 9)).toISOString(),
  status: "WHATEVER",
  replyText: null,
  replyTimestamp: null,
  ...overrides,
});

const envelope = (data: unknown[], page = 1, totalPages = 1, total = data.length) =>
  HttpResponse.json({ success: true, data, error: null, meta: { total, page, limit: 20, totalPages } });

const rowOf = (text: string) => screen.getByText(text).closest("li") as HTMLElement;

describe("Inquiry inbox shows exactly what the backend returns (REQ-FUNC-PORTAL.7, Invariant 8)", () => {
  it("sends ONLY page and limit: no Collection Center id anywhere", async () => {
    await open();
    await screen.findByText("My last payment is not in my account.");
    const requests = seen.filter((r) => r.includes("/api/v1/inquiries"));
    expect(requests).toHaveLength(1);
    const url = new URL(requests[0].split(" ")[1]);
    expect(url.pathname).toBe("/api/v1/inquiries");
    expect([...url.searchParams.keys()].sort()).toEqual(["limit", "page"]);
    expect(requests[0]).not.toContain("mock-center-1");
    expect(requests[0].toLowerCase()).not.toContain("collectioncenter");
  });

  it("renders every item as returned: never filters by center and never merges pages", async () => {
    server.use(
      http.get(INQUIRIES, ({ request }) => {
        const page = new URL(request.url).searchParams.get("page");
        return page === "2"
          ? envelope([item(3)], 2, 2, 3)
          : envelope([item(1), item(2, { collectionCenterId: "some-other-center" })], 1, 2, 3);
      }),
    );
    const user = await open();
    expect(await screen.findByText("Question number 1")).toBeInTheDocument();
    expect(screen.getByText("Question number 2")).toBeInTheDocument(); // not filtered out
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Question number 3")).toBeInTheDocument();
    expect(screen.queryByText("Question number 1")).not.toBeInTheDocument(); // not merged
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
  });

  it("renders the default list newest first with Open and Replied chips", async () => {
    await open();
    await screen.findByText("Please call me back.");
    const items = within(screen.getByRole("main")).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Please call me back.");
    expect(screen.getAllByText("Open")).toHaveLength(3);
    expect(screen.getAllByText("Replied")).toHaveLength(2);
    expect(screen.getAllByText("We will check and call you.", { selector: "p" })).toHaveLength(2);
  });

  it("derives the status from replyText only (TBD-17), whatever status text the server sends", async () => {
    server.use(
      http.get(INQUIRIES, () =>
        envelope([
          item(1, { status: "OPEN_AND_PENDING", replyText: "Done.", replyTimestamp: "2026-01-05T09:00:00Z" }),
          item(2, { status: "REPLIED" }),
        ]),
      ),
    );
    await open();
    await screen.findByText("Question number 1");
    expect(within(rowOf("Question number 1")).getByText("Replied")).toBeInTheDocument();
    expect(within(rowOf("Question number 2")).getByText("Open")).toBeInTheDocument();
  });

  it("looks the Farmer up in the saved list, with a fallback", async () => {
    await seedSession();
    await farmerCache.replaceAll("mock-center-1", MOCK_FARMERS);
    server.use(http.get(INQUIRIES, () => envelope([item(1), item(2, { farmerId: "not-cached" })])));
    renderApp("/inquiries");
    await screen.findByText("Question number 1");
    await waitFor(() =>
      expect(within(rowOf("Question number 1")).getByText(`Farmer ${MOCK_FARMERS[1].mobileNumber}`)).toBeInTheDocument(),
    );
    expect(within(rowOf("Question number 2")).getByText("Farmer not in the saved list")).toBeInTheDocument();
  });

  it("an initial-load 403 goes to /403", async () => {
    server.use(http.get(INQUIRIES, () => HttpResponse.json({ success: false, error: "SECRET" }, { status: 403 })));
    await open();
    expect(await screen.findByRole("heading", { name: "Access denied" })).toBeInTheDocument();
    expect(screen.queryByText("SECRET")).not.toBeInTheDocument();
  });

  it("shows an empty state and an inline error with Try again", async () => {
    server.use(http.get(INQUIRIES, () => envelope([])));
    await open();
    expect(await screen.findByText("There are no Inquiries yet.")).toBeInTheDocument();
  });

  it("shows an inline error when the list cannot be loaded", async () => {
    server.use(http.get(INQUIRIES, () => HttpResponse.error()));
    await open();
    expect(await screen.findByText(/Could not load the Inquiries/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

describe("reply to an Inquiry (REQ-FUNC-PORTAL.8, REQ-FUNC-SMS.4)", () => {
  it("Staff see the list read-only with no composer", async () => {
    await open("COLLECTION_CENTER_STAFF");
    await screen.findByText("Please call me back.");
    expect(screen.queryByLabelText("Your reply")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send reply" })).not.toBeInTheDocument();
  });

  it("offers the composer only for Open Inquiries, with the fixed SMS note", async () => {
    await open();
    await screen.findByText("Please call me back.");
    expect(screen.getAllByLabelText("Your reply")).toHaveLength(3); // 3 Open of 5
    expect(
      screen.getAllByText("This reply is sent to the Farmer by SMS, whatever phone they use.").length,
    ).toBeGreaterThan(0);
  });

  it("sends through a two-step confirm and updates the item in place", async () => {
    const user = await open();
    await screen.findByText("Please call me back.");
    const row = rowOf("Please call me back.");
    await user.type(within(row).getByLabelText("Your reply"), "We will call you tomorrow.");
    await user.click(within(row).getByRole("button", { name: "Send reply" }));
    expect(within(row).getByText("Send this reply by SMS? It cannot be edited afterwards.")).toBeInTheDocument();
    expect(seen.some((r) => r.startsWith("PUT"))).toBe(false); // nothing is sent before the confirm

    await user.click(within(row).getByRole("button", { name: "Yes, send" }));
    expect(await within(row).findByText("Reply saved. The SMS will be sent.")).toBeInTheDocument();
    expect(within(row).getByText("Replied")).toBeInTheDocument();
    expect(within(row).getByText("We will call you tomorrow.")).toBeInTheDocument();
    expect(within(row).queryByLabelText("Your reply")).not.toBeInTheDocument();
    expect(screen.queryByText(/delivered/i)).not.toBeInTheDocument(); // never claims delivery
  });

  it("Cancel returns to the composer and sends nothing", async () => {
    const user = await open();
    await screen.findByText("Please call me back.");
    const row = rowOf("Please call me back.");
    await user.type(within(row).getByLabelText("Your reply"), "Hello");
    await user.click(within(row).getByRole("button", { name: "Send reply" }));
    await user.click(within(row).getByRole("button", { name: "Cancel" }));
    expect(within(row).getByRole("button", { name: "Send reply" })).toBeInTheDocument();
    expect(within(row).getByLabelText("Your reply")).toHaveValue("Hello");
    expect(seen.some((r) => r.startsWith("PUT"))).toBe(false);
  });

  it("requires a reply and does not ask for confirmation without one", async () => {
    const user = await open();
    await screen.findByText("Please call me back.");
    const row = rowOf("Please call me back.");
    await user.click(within(row).getByRole("button", { name: "Send reply" }));
    expect(within(row).getByLabelText("Your reply")).toHaveAccessibleDescription(/Write a reply first\./);
    expect(within(row).queryByText(/Send this reply by SMS/)).not.toBeInTheDocument();
  });

  it("sends once for a double tap on Yes, send", async () => {
    let calls = 0;
    server.use(
      http.put(REPLY, async () => {
        calls += 1;
        await new Promise((resolve) => setTimeout(resolve, 80));
        return HttpResponse.json({
          success: true,
          data: item(5, { replyText: "Once.", replyTimestamp: "2026-01-06T09:00:00Z" }),
          error: null,
          meta: null,
        });
      }),
    );
    const user = await open();
    await screen.findByText("Please call me back.");
    const row = rowOf("Please call me back.");
    await user.type(within(row).getByLabelText("Your reply"), "Once.");
    await user.click(within(row).getByRole("button", { name: "Send reply" }));
    await user.dblClick(within(row).getByRole("button", { name: "Yes, send" }));
    await screen.findByText("Reply saved. The SMS will be sent.");
    expect(calls).toBe(1);
  });

  it("keeps the typed reply on a network error (unknown outcome, see writeOutcome)", async () => {
    server.use(http.put(REPLY, () => HttpResponse.error()));
    const user = await open();
    await screen.findByText("Please call me back.");
    const row = rowOf("Please call me back.");
    await user.type(within(row).getByLabelText("Your reply"), "Keep me");
    await user.click(within(row).getByRole("button", { name: "Send reply" }));
    await user.click(within(row).getByRole("button", { name: "Yes, send" }));
    expect(await within(row).findByText(/We could not confirm that the reply was sent/)).toBeInTheDocument();
    expect(within(row).getByLabelText("Your reply")).toHaveValue("Keep me");
    expect(within(row).getByText("Open")).toBeInTheDocument();
  });

  it.each([
    [403, /Only a Collection Center Admin of this Inquiry's Collection Center can reply/],
    [404, /This Inquiry was not found/],
  ])("shows a %i inline", async (status, message) => {
    server.use(http.put(REPLY, () => HttpResponse.json({ success: false, error: "x" }, { status })));
    const user = await open();
    await screen.findByText("Please call me back.");
    const row = rowOf("Please call me back.");
    await user.type(within(row).getByLabelText("Your reply"), "Hi");
    await user.click(within(row).getByRole("button", { name: "Send reply" }));
    await user.click(within(row).getByRole("button", { name: "Yes, send" }));
    expect(await within(row).findByText(message)).toBeInTheDocument();
    expect(within(row).getByLabelText("Your reply")).toHaveValue("Hi");
  });

  it("disables the composer offline while the loaded Inquiries stay visible", async () => {
    await open();
    await screen.findByText("Please call me back.");
    setOnline(false);
    expect(screen.getByText(/You are offline/)).toBeInTheDocument();
    for (const button of screen.getAllByRole("button", { name: "Send reply" })) expect(button).toBeDisabled();
    expect(screen.getByText("Please call me back.")).toBeInTheDocument();
  });
});

describe("lost reply response: unknown outcome protocol (REQ-FUNC-PORTAL.8, Stage 5 hardening A2)", () => {
  const CHECK = "We could not confirm that the reply was sent. Check this Inquiry before sending again.";

  async function sendLost(saveBeforeLoss: boolean) {
    let puts = 0;
    let lists = 0;
    server.use(
      http.get(INQUIRIES, ({ request }) => {
        lists += 1;
        const newestFirst = [...db.inquiries].sort((a, b) =>
          a.submissionTimestamp < b.submissionTimestamp ? 1 : -1,
        );
        void request;
        return envelope(newestFirst);
      }),
      http.put(REPLY, async ({ params }) => {
        puts += 1;
        if (saveBeforeLoss) {
          const inquiry = db.inquiries.find((i) => i.inquiryId === params.id);
          if (inquiry) {
            inquiry.replyText = "Typed reply";
            inquiry.replyTimestamp = new Date().toISOString();
          }
        }
        return HttpResponse.error(); // the server recorded it (or not), the answer never arrives
      }),
    );
    const user = await open();
    await screen.findByText("Please call me back.");
    const row = rowOf("Please call me back.");
    await user.type(within(row).getByLabelText("Your reply"), "Typed reply");
    await user.click(within(row).getByRole("button", { name: "Send reply" }));
    await user.click(within(row).getByRole("button", { name: "Yes, send" }));
    return { row, getPuts: () => puts, getLists: () => lists };
  }

  it("reloads the list, keeps the typed text and asks the Admin to check first", async () => {
    const { getPuts, getLists } = await sendLost(false);
    expect(await screen.findByText(CHECK)).toBeInTheDocument();
    await waitFor(() => expect(getLists()).toBe(2)); // initial load plus the reload
    const row = rowOf("Please call me back.");
    expect(within(row).getByLabelText("Your reply")).toHaveValue("Typed reply");
    expect(getPuts()).toBe(1); // no automatic retry
  });

  it("when the reply WAS recorded, the reload shows it and the composer disappears", async () => {
    await sendLost(true);
    await waitFor(() => expect(within(rowOf("Please call me back.")).getByText("Replied")).toBeInTheDocument());
    const row = rowOf("Please call me back.");
    expect(within(row).queryByLabelText("Your reply")).not.toBeInTheDocument();
    expect(within(row).getByText("Typed reply", { selector: "p" })).toBeInTheDocument();
  });
});
