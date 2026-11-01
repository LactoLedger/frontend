import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderApp, seedPortalSession, seedSession } from "../../test/renderApp";

const NOTE = /You do not need to install an app\./;

describe("Farmer Portal no-install note (REQ-NF-USAB-4.4)", () => {
  it("is shown in the portal shell and OK hides it", async () => {
    const user = userEvent.setup();
    seedPortalSession();
    renderApp("/portal/dashboard");
    expect(await screen.findByText(NOTE)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "OK" }));
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });

  it("offers no install button and ignores beforeinstallprompt", async () => {
    seedPortalSession();
    renderApp("/portal/dashboard");
    await screen.findByText(NOTE);
    act(() => {
      window.dispatchEvent(new Event("beforeinstallprompt"));
    });
    for (const button of screen.getAllByRole("button")) {
      expect(button.textContent).not.toMatch(/install/i);
    }
    expect(screen.getByText(NOTE)).toBeInTheDocument();
  });

  it("is absent from the Staff shell", async () => {
    await seedSession();
    renderApp("/farmers");
    await screen.findByRole("navigation", { name: "Main" });
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });
});
