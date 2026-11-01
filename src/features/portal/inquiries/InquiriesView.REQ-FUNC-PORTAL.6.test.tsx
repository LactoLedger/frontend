import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../../mocks/mockDb";
import { server } from "../../../mocks/server";
import { renderApp, seedPortalSession } from "../../../test/renderApp";

const INQUIRIES = "*/api/v1/inquiries";

function setOnline(value: boolean) {
  Object.defineProperty(navigator, "onLine", { configurable: true, value });
  act(() => {
    window.dispatchEvent(new Event(value ? "online" : "offline"));
  });
}
afterEach(() => setOnline(true));

async function open() {
  const user = userEvent.setup();
  seedPortalSession();
  renderApp("/portal/inquiries");
  const box = await screen.findByRole("textbox", { name: /Your question or problem/ });
  return { user, box };
}

function recordPosts() {
  const bodies: unknown[] = [];
  server.use(
    http.post(INQUIRIES, async ({ request }) => {
      bodies.push(await request.clone().json());
      return HttpResponse.json({ success: true, data: {}, error: null, meta: null }, { status: 201 });
    }),
  );
  return bodies;
}

describe("Farmer Portal Inquiry form (REQ-FUNC-PORTAL.6)", () => {
  it("is text only: one textbox and no way to choose a Collection Center", async () => {
    await open();
    const form = screen.getByRole("region", { name: "Send an Inquiry" });
    expect(within(form).getAllByRole("textbox")).toHaveLength(1);
    for (const role of ["combobox", "listbox", "radio", "radiogroup", "checkbox"] as const) {
      expect(within(form).queryAllByRole(role)).toHaveLength(0);
    }
    expect(within(form).queryByLabelText(/Collection Center/i)).not.toBeInTheDocument();
    expect(within(form).getByText("Your Inquiry goes to your own Collection Center automatically.")).toBeInTheDocument();
  });

  it("sends exactly { inquiryText } with the trimmed text", async () => {
    const bodies = recordPosts();
    const { user, box } = await open();
    await user.type(box, "  Hello there  ");
    await user.click(screen.getByRole("button", { name: "Send Inquiry" }));
    await screen.findByText(/Your Inquiry was sent to your Collection Center/);
    expect(bodies).toEqual([{ inquiryText: "Hello there" }]);
  });

  it("blank text gives the inline error and no request", async () => {
    const bodies = recordPosts();
    const { user, box } = await open();
    await user.type(box, "   ");
    await user.click(screen.getByRole("button", { name: "Send Inquiry" }));
    expect(await screen.findByText("Write your question first.")).toBeInTheDocument();
    expect(box).toHaveAttribute("aria-invalid", "true");
    expect(bodies).toHaveLength(0);
  });

  it("1001 characters gives the inline error and no request; exactly 1000 is sent", async () => {
    const bodies = recordPosts();
    const { user, box } = await open();
    await user.click(box);
    await user.paste("a".repeat(1001));
    await user.click(screen.getByRole("button", { name: "Send Inquiry" }));
    expect(await screen.findByText("Please keep your Inquiry to 1000 characters or fewer.")).toBeInTheDocument();
    expect(bodies).toHaveLength(0);
    await user.clear(box);
    await user.paste("a".repeat(1000));
    await user.click(screen.getByRole("button", { name: "Send Inquiry" }));
    await screen.findByText(/Your Inquiry was sent/);
    expect(bodies).toHaveLength(1);
  });

  it("success clears the box, shows the message and the new Inquiry appears in the list", async () => {
    const { user, box } = await open();
    await screen.findByText("Why was my balance lower last week?");
    await user.type(box, "A brand new question");
    await user.click(screen.getByRole("button", { name: "Send Inquiry" }));
    await screen.findByText(/The reply will appear below and will also be sent to you by SMS\./);
    expect(box).toHaveValue("");
    const list = screen.getByRole("region", { name: "Your past Inquiries" });
    expect(await within(list).findByText("A brand new question")).toBeInTheDocument();
    expect(within(list).getAllByText("Waiting for a reply")).toHaveLength(2);
  });

  it("a double tap sends one request", async () => {
    let count = 0;
    server.use(
      http.post(INQUIRIES, async () => {
        count += 1;
        await new Promise((resolve) => setTimeout(resolve, 100));
        return HttpResponse.json({ success: true, data: {}, error: null, meta: null }, { status: 201 });
      }),
    );
    const { user, box } = await open();
    await user.type(box, "Once only");
    const send = screen.getByRole("button", { name: "Send Inquiry" });
    await user.dblClick(send);
    await screen.findByText(/Your Inquiry was sent/);
    expect(count).toBe(1);
  });

  it("shows status-based messages and never the server text", async () => {
    for (const [status, text] of [
      [400, "Your Inquiry was not accepted. Check the text and try again."],
      [403, "You cannot send an Inquiry from this sign-in."],
    ] as const) {
      server.use(http.post(INQUIRIES, () => HttpResponse.json({ success: false, error: "SERVER-TEXT" }, { status })));
      const { user, box } = await open();
      await user.type(box, "Something");
      await user.click(screen.getByRole("button", { name: "Send Inquiry" }));
      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(screen.queryByText(/SERVER-TEXT/)).not.toBeInTheDocument();
      expect(box).toHaveValue("Something");
      cleanup();
    }
  });

  it("an unknown outcome keeps the text, asks to check the list, reloads and never resends by itself", async () => {
    let posts = 0;
    const { user, box } = await open();
    db.dropNextResponse = true;
    server.events.on("request:start", ({ request }) => {
      if (request.method === "POST") posts += 1;
    });
    await user.type(box, "Did this arrive?");
    await user.click(screen.getByRole("button", { name: "Send Inquiry" }));
    expect(await screen.findByText(/We could not confirm that your Inquiry was sent/)).toBeInTheDocument();
    expect(box).toHaveValue("Did this arrive?");
    const list = screen.getByRole("region", { name: "Your past Inquiries" });
    expect(await within(list).findByText("Did this arrive?")).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(posts).toBe(1);
    server.events.removeAllListeners();
  });

  it("offline disables the button", async () => {
    await open();
    setOnline(false);
    await waitFor(() => expect(screen.getByRole("button", { name: "Send Inquiry" })).toBeDisabled());
  });
});
