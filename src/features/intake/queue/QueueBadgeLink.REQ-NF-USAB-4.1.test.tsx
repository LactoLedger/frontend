import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../../../mocks/server";
import { currentLocation, renderApp, seedSession } from "../../../test/renderApp";
import { queue } from "./queueStore";
import { makeRecord } from "./queueTestUtils";

describe("queue badge is a link to the Saved Intakes panel (REQ-NF-USAB-4.1)", () => {
  it("links to /intake/new#saved-intakes and the panel takes focus", async () => {
    server.use(http.post("*/api/v1/intakes", () => HttpResponse.error()));
    await queue.enqueue(makeRecord());
    await seedSession();
    renderApp("/farmers");
    const link = await screen.findByRole("link", { name: /Saved Intakes: 1 waiting to send/ });
    expect(link).toHaveAttribute("href", "/intake/new#saved-intakes");
    await userEvent.setup().click(link);
    expect(currentLocation()).toBe("/intake/new#saved-intakes");
    const panel = await screen.findByRole("region", { name: "Saved Intakes" });
    expect(panel).toHaveAttribute("id", "saved-intakes");
    await waitFor(() => expect(panel).toHaveFocus());
  });

  it("shows the all-sent text inside the link when the queue is empty", async () => {
    await seedSession();
    renderApp("/intake/new");
    expect(await screen.findByRole("link", { name: /Saved Intakes: All Intakes sent/ })).toBeInTheDocument();
  });
});
