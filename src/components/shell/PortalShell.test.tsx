import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { getPortalToken } from "../../auth/portalSession";
import { currentLocation, renderApp, seedPortalSession } from "../../test/renderApp";

describe("PortalShell (SRS §4.1)", () => {
  it("has three nav links, marks the active one and has no Profile link", async () => {
    seedPortalSession();
    renderApp("/portal/receipts");
    const nav = within(await screen.findByRole("navigation", { name: "Main" }));
    expect(nav.getAllByRole("link")).toHaveLength(3);
    expect(nav.getByRole("link", { name: "Receipts" })).toHaveAttribute("aria-current", "page");
    for (const name of ["Dashboard", "Inquiries"]) {
      expect(nav.getByRole("link", { name })).not.toHaveAttribute("aria-current");
    }
    expect(screen.queryByRole("link", { name: /Profile/ })).not.toBeInTheDocument();
    expect(screen.getByText("Farmer Portal")).toBeInTheDocument();
  });

  it("Sign out clears the session and goes to /portal/login", async () => {
    const user = userEvent.setup();
    seedPortalSession();
    renderApp("/portal/dashboard");
    await user.click(await screen.findByRole("button", { name: "Sign out" }));
    await screen.findByLabelText("Mobile number");
    expect(getPortalToken()).toBeNull();
    expect(currentLocation()).toBe("/portal/login");
  });
});
