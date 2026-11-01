import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderApp, seedAggregatorSession } from "../../test/renderApp";
import { ALLOWED_CONTROL_NAMES, nameOf, readOnlyViolations } from "../../test/readOnlyGuard";

// The global setup mocks `virtual:pwa-register/react` with needRefresh = false. This file makes it switchable.
const pwa = vi.hoisted(() => ({ needRefresh: false }));
vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: () => ({
    needRefresh: [pwa.needRefresh, () => undefined],
    offlineReady: [false, () => undefined],
    updateServiceWorker: () => Promise.resolve(),
  }),
}));

async function open() {
  seedAggregatorSession();
  renderApp("/aggregator/dashboard");
  await screen.findByRole("table");
}

describe("Aggregator shell update banner (REQ-FUNC-AUTH.4)", () => {
  it("is hidden by default and adds no control", async () => {
    pwa.needRefresh = false;
    await open();
    expect(screen.queryByText("A new version is ready.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reload" })).not.toBeInTheDocument();
    const names = Array.from(document.querySelectorAll("button, select")).map((element) => nameOf(element));
    expect(names.sort()).toEqual(["Next", "Per page", "Period", "Previous", "Sign out"].sort());
  });

  it("shows 'A new version is ready.' and exactly one Reload button when a new version is waiting", async () => {
    pwa.needRefresh = true;
    await open();
    const banner = screen.getByText("A new version is ready.").closest("div") as HTMLElement;
    expect(within(banner).getAllByRole("button")).toHaveLength(1);
    expect(within(banner).getByRole("button", { name: "Reload" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Reload" })).toHaveLength(1);
  });

  it("the read-only guard still passes in that state, with only that one extra control name", async () => {
    pwa.needRefresh = true;
    await open();
    expect(readOnlyViolations(document.body)).toEqual([]);
    const names = Array.from(document.querySelectorAll("button, select")).map((element) => nameOf(element));
    expect(names.sort()).toEqual(["Next", "Per page", "Period", "Previous", "Reload", "Sign out"].sort());
    expect(ALLOWED_CONTROL_NAMES).toContain("Reload");
  });
});
