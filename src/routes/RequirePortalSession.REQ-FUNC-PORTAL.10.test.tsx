import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { currentLocation, renderApp, seedPortalSession, seedSession } from "../test/renderApp";

describe("RequirePortalSession (UX guard; REQ-FUNC-PORTAL.10)", () => {
  it("sends an anonymous visitor to /portal/login", async () => {
    renderApp("/portal/receipts");
    await screen.findByRole("heading", { name: /Farmer Portal/ });
    expect(currentLocation()).toBe("/portal/login");
  });

  it("a Staff session does not open portal routes", async () => {
    await seedSession("COLLECTION_CENTER_ADMIN");
    renderApp("/portal/dashboard");
    await screen.findByLabelText("Mobile number");
    expect(currentLocation()).toBe("/portal/login");
  });

  it("a portal session does not open Staff routes", async () => {
    seedPortalSession();
    renderApp("/farmers");
    await screen.findByLabelText("Username");
    expect(currentLocation()).toBe("/login");
  });

  it("a portal session opens the portal routes and /portal redirects to the dashboard", async () => {
    seedPortalSession();
    renderApp("/portal");
    await screen.findByRole("heading", { name: "Your dashboard" });
    expect(currentLocation()).toBe("/portal/dashboard");
  });
});
