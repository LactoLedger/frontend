import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AggregatorAuthContext } from "../auth/aggregatorAuthContext";
import type { AggregatorAuthContextValue } from "../auth/aggregatorAuthContext";
import { currentLocation, renderApp, seedAggregatorSession, seedPortalSession, seedSession } from "../test/renderApp";
import LocationSpy from "../test/LocationSpy";
import RequireAggregatorSession from "./RequireAggregatorSession";

describe("RequireAggregatorSession (UX guard; REQ-FUNC-AUTH.4)", () => {
  it("sends an anonymous visitor to /aggregator/login with the from state", async () => {
    renderApp("/aggregator/dashboard");
    await screen.findByLabelText("Username");
    await waitFor(() => expect(currentLocation()).toBe("/aggregator/login"));
  });

  it("returns to the requested page after sign-in (from state is kept)", async () => {
    const user = userEvent.setup();
    renderApp("/aggregator/dashboard");
    await user.type(await screen.findByLabelText("Username"), "demo-aggregator");
    await user.type(screen.getByLabelText("Password"), "demo-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await screen.findByRole("heading", { name: "Network overview" });
    await waitFor(() => expect(currentLocation()).toBe("/aggregator/dashboard"));
  });

  it("an aggregator session opens the dashboard and /aggregator redirects to it", async () => {
    seedAggregatorSession();
    renderApp("/aggregator");
    await screen.findByRole("heading", { name: "Network overview" });
    await waitFor(() => expect(currentLocation()).toBe("/aggregator/dashboard"));
  });

  it("a Staff-only session is still redirected", async () => {
    await seedSession("COLLECTION_CENTER_ADMIN");
    renderApp("/aggregator/dashboard");
    await screen.findByLabelText("Username");
    await waitFor(() => expect(currentLocation()).toBe("/aggregator/login"));
  });

  it("a Farmer-only session is still redirected", async () => {
    seedPortalSession();
    renderApp("/aggregator/dashboard");
    await screen.findByLabelText("Username");
    await waitFor(() => expect(currentLocation()).toBe("/aggregator/login"));
  });

  it("an aggregator session does not open Staff or portal routes", async () => {
    seedAggregatorSession();
    renderApp("/farmers");
    await screen.findByLabelText("Username");
    await waitFor(() => expect(currentLocation()).toBe("/login"));
  });

  it("an authenticated session with an unexpected role goes to /403", async () => {
    const value: AggregatorAuthContextValue = {
      status: "authenticated",
      role: "SOMETHING_ELSE",
      expired: false,
      login: vi.fn(),
      logout: vi.fn(),
    };
    render(
      <MemoryRouter initialEntries={["/aggregator/dashboard"]}>
        <LocationSpy />
        <AggregatorAuthContext.Provider value={value}>
          <Routes>
            <Route element={<RequireAggregatorSession />}>
              <Route path="/aggregator/dashboard" element={<p>secret</p>} />
            </Route>
            <Route path="/403" element={<p>forbidden</p>} />
          </Routes>
        </AggregatorAuthContext.Provider>
      </MemoryRouter>,
    );
    await screen.findByText("forbidden");
    expect(screen.queryByText("secret")).not.toBeInTheDocument();
    await waitFor(() => expect(currentLocation()).toBe("/403"));
  });
});
