import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../mocks/mockDb";
import { server } from "../../mocks/server";
import { renderApp, seedSession } from "../../test/renderApp";
import { CENTER_CREATED_NOTICE } from "./centerMessages";

function setOnline(value: boolean) {
  Object.defineProperty(navigator, "onLine", { configurable: true, value });
  act(() => {
    window.dispatchEvent(new Event(value ? "online" : "offline"));
  });
}
afterEach(() => setOnline(true));

async function open(role = "COLLECTION_CENTER_ADMIN", path = "/collection-centers") {
  await seedSession(role);
  renderApp(path);
  return userEvent.setup();
}

const staffRegion = () => screen.getByRole("region", { name: "Staff/Admin accounts" });
const field = (label: string) => screen.getByLabelText(label);

async function fillStaff(user: ReturnType<typeof userEvent.setup>, username: string, password: string, role = "STAFF") {
  await user.type(field("Username"), username);
  await user.type(field("Password"), password);
  await user.selectOptions(field("Role"), role);
}

describe("own Collection Center and Staff/Admin list (REQ-FUNC-FARMCC.5, REQ-NF-PERF-1.4)", () => {
  it("shows the own center read-only", async () => {
    await open();
    const own = await screen.findByRole("region", { name: "Your Collection Center" });
    expect(within(own).getByText("Demo Collection Center")).toBeInTheDocument();
    expect(within(own).getByText("Central")).toBeInTheDocument();
  });

  it("lists accounts ordered by username with roles in plain words", async () => {
    await open();
    await screen.findByText("demo-admin");
    const rows = within(staffRegion()).getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent("demo-admin");
    expect(rows[0]).toHaveTextContent("Collection Center Admin");
    expect(rows[1]).toHaveTextContent("demo-staff");
    expect(rows[1]).toHaveTextContent("Collection Center Staff");
    expect(staffRegion().textContent).not.toMatch(/password|hash/i);
  });

  it("pages the list from the server meta", async () => {
    for (let i = 0; i < 25; i++) {
      db.staff.push({
        staffId: `extra-${i}`,
        username: `user-${String(i).padStart(2, "0")}`,
        role: "STAFF",
        collectionCenterId: "mock-center-1",
      });
    }
    const user = await open();
    expect(await screen.findByText("Page 1 of 2")).toBeInTheDocument();
    expect(screen.getByText("27 in total")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Page 2 of 2")).toBeInTheDocument();
    await waitFor(() => expect(within(staffRegion()).getAllByRole("row")).toHaveLength(8)); // header + 7
  });

  it("an initial-load 403 goes to /403", async () => {
    server.use(
      http.get("*/api/v1/collection-centers/:id/staff", () =>
        HttpResponse.json({ success: false, error: "x" }, { status: 403 }),
      ),
    );
    await open();
    expect(await screen.findByRole("heading", { name: "Access denied" })).toBeInTheDocument();
  });

  it("shows an inline error with Try again for other failures", async () => {
    server.use(http.get("*/api/v1/collection-centers/:id/staff", () => HttpResponse.error()));
    await open();
    expect(await screen.findByText(/Could not load the accounts/)).toBeInTheDocument();
  });
});

describe("Admin-only forms (TBD-07, ADR-0006 D5)", () => {
  it("Staff see the list and one line, but no admin forms", async () => {
    await open("COLLECTION_CENTER_STAFF");
    await screen.findByText("demo-admin");
    expect(
      screen.getByText("Only a Collection Center Admin can add accounts or register Collection Centers."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Create Staff/Admin account" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Register a Collection Center" })).not.toBeInTheDocument();
  });

  it("Admin sees both forms", async () => {
    await open();
    expect(await screen.findByRole("heading", { name: "Create Staff/Admin account" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Register a Collection Center" })).toBeInTheDocument();
  });
});

describe("create Staff/Admin account (REQ-FUNC-FARMCC.6)", () => {
  it("creates the account, refreshes the list and clears the password", async () => {
    const user = await open();
    await screen.findByText("demo-admin");
    await fillStaff(user, "new-user", "longenough1");
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("Account created for new-user.")).toBeInTheDocument();
    expect(await within(staffRegion()).findByText("new-user")).toBeInTheDocument();
    expect(field("Password")).toHaveValue("");
    expect(document.body.textContent).not.toContain("longenough1");
  });

  it("uses autocomplete new-password and a Show password checkbox", async () => {
    const user = await open();
    await screen.findByRole("heading", { name: "Create Staff/Admin account" });
    expect(field("Password")).toHaveAttribute("autocomplete", "new-password");
    expect(field("Password")).toHaveAttribute("type", "password");
    await user.click(screen.getByLabelText("Show password"));
    expect(field("Password")).toHaveAttribute("type", "text");
  });

  it("maps 409 to the username field (case-insensitive) and still clears the password", async () => {
    const user = await open();
    await screen.findByText("demo-admin");
    await fillStaff(user, "DEMO-ADMIN", "longenough1");
    await user.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(field("Username")).toHaveAccessibleDescription("This username is already in use."));
    expect(field("Password")).toHaveValue("");
  });

  it.each([
    [400, /The account was not accepted/],
    [404, /This Collection Center was not found/],
    [403, /Only a Collection Center Admin can add accounts/],
  ])("maps a %i to a form-level message", async (status, message) => {
    server.use(
      http.post("*/api/v1/collection-centers/:id/staff", () =>
        HttpResponse.json({ success: false, error: "x" }, { status }),
      ),
    );
    const user = await open();
    await screen.findByText("demo-admin");
    await fillStaff(user, "someone", "longenough1");
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(field("Password")).toHaveValue("");
  });

  it("enforces the password boundaries inline (7/8 characters, 72/73 bytes)", async () => {
    const user = await open();
    await screen.findByRole("heading", { name: "Create Staff/Admin account" });
    await user.type(field("Password"), "1234567");
    await user.tab();
    expect(field("Password")).toHaveAccessibleDescription(/At least 8 characters.*Use at least 8 characters/);
    await user.type(field("Password"), "8");
    expect(field("Password")).not.toHaveAttribute("aria-invalid");

    await user.clear(field("Password"));
    await user.type(field("Password"), "é".repeat(37)); // 74 bytes
    expect(field("Password")).toHaveAccessibleDescription(/too long/);
    await user.clear(field("Password"));
    await user.type(field("Password"), "é".repeat(36)); // 72 bytes
    expect(field("Password")).not.toHaveAttribute("aria-invalid");
  });

  it("validates username and role inline and focuses the first invalid field", async () => {
    const user = await open();
    await screen.findByRole("heading", { name: "Create Staff/Admin account" });
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(field("Username")).toHaveFocus();
    expect(field("Role")).toHaveAccessibleDescription("Choose a role.");
    await user.type(field("Username"), "has space");
    expect(field("Username")).toHaveAccessibleDescription(/no spaces/);
  });

  it("sends exactly one request for a double tap", async () => {
    let calls = 0;
    server.use(
      http.post("*/api/v1/collection-centers/:id/staff", async () => {
        calls += 1;
        await new Promise((resolve) => setTimeout(resolve, 80));
        return HttpResponse.json(
          { success: true, data: { staffId: "s-9", username: "dbl", role: "STAFF" }, error: null, meta: null },
          { status: 201 },
        );
      }),
    );
    const user = await open();
    await screen.findByText("demo-admin");
    await fillStaff(user, "dbl", "longenough1");
    await user.dblClick(screen.getByRole("button", { name: "Create account" }));
    await screen.findByText("Account created for dbl.");
    expect(calls).toBe(1);
  });
});

describe("register a Collection Center (REQ-FUNC-FARMCC.5, TBD-18)", () => {
  it("creates it and tells the Admin plainly that it is not visible and has no Admin yet", async () => {
    const user = await open();
    await screen.findByRole("heading", { name: "Register a Collection Center" });
    await user.type(field("Name"), "North Center");
    await user.type(field("Region"), "Northern");
    await user.click(screen.getByRole("button", { name: "Register Collection Center" }));
    expect(await screen.findByText("Created: North Center, Northern")).toBeInTheDocument();
    expect(screen.getByText(CENTER_CREATED_NOTICE)).toBeInTheDocument();
    expect(CENTER_CREATED_NOTICE).toBe(
      "This Collection Center was created. You cannot see it from this account, and it has no Staff/Admin accounts yet. Its first Admin must be set up by the system operator.",
    );
    // The new center is not added to anything visible to its creator.
    expect(screen.queryByText("North Center", { selector: "dd" })).not.toBeInTheDocument();
  });

  it("validates name and region inline", async () => {
    const user = await open();
    await screen.findByRole("heading", { name: "Register a Collection Center" });
    await user.click(screen.getByRole("button", { name: "Register Collection Center" }));
    expect(field("Name")).toHaveFocus();
    expect(field("Region")).toHaveAccessibleDescription("Enter the region.");
  });

  it("maps a 403 to a form-level message", async () => {
    server.use(
      http.post("*/api/v1/collection-centers", () => HttpResponse.json({ success: false, error: "x" }, { status: 403 })),
    );
    const user = await open();
    await screen.findByRole("heading", { name: "Register a Collection Center" });
    await user.type(field("Name"), "N");
    await user.type(field("Region"), "R");
    await user.click(screen.getByRole("button", { name: "Register Collection Center" }));
    expect(await screen.findByText(/Only a Collection Center Admin can register/)).toBeInTheDocument();
  });

  it("disables the writes offline and keeps the list visible", async () => {
    await open();
    await screen.findByText("demo-admin");
    setOnline(false);
    expect(screen.getByRole("button", { name: "Create account" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Register Collection Center" })).toBeDisabled();
    expect(screen.getByText("demo-admin")).toBeInTheDocument();
    expect(screen.getByText(/You are offline/)).toBeInTheDocument();
  });
});
