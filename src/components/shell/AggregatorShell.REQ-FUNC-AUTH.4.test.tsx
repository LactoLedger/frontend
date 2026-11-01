import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { getAggregatorToken } from "../../auth/aggregatorSession";
import { currentLocation, renderApp, seedAggregatorSession } from "../../test/renderApp";

describe("AggregatorShell (REQ-FUNC-AUTH.4)", () => {
  it("shows the wordmark, the label, the online chip and the page title", async () => {
    seedAggregatorSession();
    renderApp("/aggregator/dashboard");
    const banner = within(await screen.findByRole("banner"));
    expect(banner.getByText(/LactoLedger/)).toBeInTheDocument();
    expect(banner.getByText("Aggregator Management")).toBeInTheDocument();
    expect(banner.getByRole("status")).toHaveTextContent(/Online|Offline/);
    expect(screen.getByRole("heading", { level: 1, name: "Network overview" })).toBeInTheDocument();
    expect(screen.getByText(/Read-only, aggregate metrics across all Collection Centers/)).toBeInTheDocument();
  });

  it("the shell has no links and exactly one button, Sign out (the dashboard's own controls are tested in the dashboard suite)", async () => {
    seedAggregatorSession();
    renderApp("/aggregator/dashboard");
    const banner = within(await screen.findByRole("banner"));
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.queryByRole("navigation", { name: /main|menu/i })).not.toBeInTheDocument();
    const buttons = banner.getAllByRole("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveAccessibleName("Sign out");
    expect(buttons[0]).toHaveTextContent("Sign out");
    expect(banner.queryByRole("combobox")).not.toBeInTheDocument();
    expect(document.querySelector("form, textarea, input")).toBeNull();
  });

  it("Sign out goes to /aggregator/login first, then clears the session", async () => {
    const user = userEvent.setup();
    seedAggregatorSession();
    renderApp("/aggregator/dashboard");
    await user.click(await screen.findByRole("button", { name: "Sign out" }));
    await screen.findByLabelText("Username");
    expect(getAggregatorToken()).toBeNull();
    await waitFor(() => expect(currentLocation()).toBe("/aggregator/login"));
    expect(screen.queryByText(/Your session has ended/)).not.toBeInTheDocument();
  });
});
