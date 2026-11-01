import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../../../mocks/server";
import { renderApp, seedPortalSession } from "../../../test/renderApp";

const LIST = "*/api/v1/portal/inquiries";

describe("Farmer Portal Inquiry replies (REQ-FUNC-PORTAL.9)", () => {
  it("a Farmer whose Inquiry has a reply sees the reply text and timestamp next to the original", async () => {
    seedPortalSession();
    renderApp("/portal/inquiries");
    const original = await screen.findByText("Please check my receipt from 20 July.");
    const card = original.closest("li") as HTMLElement;
    expect(within(card).getByText("Replied")).toBeInTheDocument();
    expect(within(card).getByText(/Reply received/)).toBeInTheDocument();
    expect(card.textContent).toMatch(/Reply received .+\d/);
    const reply = within(card).getByText(/The receipt is correct\./);
    expect(reply.textContent).toBe("We checked it.\nThe receipt is correct.");
    expect(reply).toHaveClass("whitespace-pre-line");
  });

  it("an open Inquiry shows Waiting for a reply and no reply block", async () => {
    seedPortalSession();
    renderApp("/portal/inquiries");
    const card = (await screen.findByText("Why was my balance lower last week?")).closest("li") as HTMLElement;
    expect(within(card).getByText("Waiting for a reply")).toBeInTheDocument();
    expect(within(card).queryByText(/Reply received/)).not.toBeInTheDocument();
  });

  it("never renders ids or the status text", async () => {
    seedPortalSession();
    renderApp("/portal/inquiries");
    await screen.findByText("Why was my balance lower last week?");
    const text = document.body.textContent ?? "";
    for (const hidden of ["mock-portal-inquiry", "mock-portal-farmer", "mock-center-1", "OPEN", "REPLIED"]) {
      expect(text).not.toContain(hidden);
    }
  });

  it("another Farmer sees only the empty state (own data only)", async () => {
    seedPortalSession(60 * 60 * 1000, "mock-farmer-token-2");
    renderApp("/portal/inquiries");
    expect(await screen.findByText("You have not sent any Inquiries yet.")).toBeInTheDocument();
    expect(screen.queryByText("Please check my receipt from 20 July.")).not.toBeInTheDocument();
  });

  it("the list request carries only page and limit", async () => {
    const keys: string[][] = [];
    server.use(
      http.get(LIST, ({ request }) => {
        keys.push([...new URL(request.url).searchParams.keys()].sort());
        return HttpResponse.json({
          success: true,
          data: [],
          error: null,
          meta: { total: 0, page: 1, limit: 20, totalPages: 0 },
        });
      }),
    );
    seedPortalSession();
    renderApp("/portal/inquiries");
    await screen.findByText("You have not sent any Inquiries yet.");
    expect(keys[0]).toEqual(["limit", "page"]);
  });
});
