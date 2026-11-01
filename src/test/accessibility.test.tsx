import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { disbursementId } from "../mocks/mockDb";
import { MOCK_FARMERS } from "../mocks/handlers";
import { farmerCache } from "../features/farmers/farmerCache";
import { axeViolations } from "./axe";
import { http, HttpResponse } from "msw";
import { server } from "../mocks/server";
import { renderApp, seedAggregatorSession, seedPortalSession, seedSession } from "./renderApp";

// Automated checks with axe-core for common accessibility problems on every Staff view (REQ-NF-USAB).
// TBD-12 is OPEN: these tests claim NO WCAG level. Colour contrast is not checked here (jsdom has no
// layout); it is on the manual release checklist.

async function open(path: string, role = "COLLECTION_CENTER_ADMIN") {
  await seedSession(role);
  await farmerCache.replaceAll("mock-center-1", MOCK_FARMERS);
  return renderApp(path);
}

async function expectNoViolations() {
  const violations = await axeViolations(document.body);
  expect(violations).toEqual([]);
}

describe("accessibility checks (axe-core) on each Staff view", () => {
  it("Login", async () => {
    renderApp("/login");
    await screen.findByRole("heading", { level: 1 });
    await expectNoViolations();
  });

  it("Intake", async () => {
    await open("/intake/new");
    await screen.findByRole("heading", { level: 1 });
    await expectNoViolations();
  });

  it("Farmers", async () => {
    await open("/farmers");
    await screen.findByRole("heading", { level: 1 });
    await screen.findAllByText(/^07\d{8}$/);
    await expectNoViolations();
  });

  it("Collection Centers", async () => {
    await open("/collection-centers");
    await screen.findByRole("heading", { level: 1 });
    await screen.findAllByText("Demo Collection Center");
    await expectNoViolations();
  });

  it("Inquiries", async () => {
    await open("/inquiries");
    await screen.findByText("Please call me back.");
    await expectNoViolations();
  });

  it("Disbursements: list", async () => {
    await open("/disbursements");
    await screen.findAllByRole("button", { name: /View details of Disbursement/ });
    await expectNoViolations();
  });

  it("Disbursements: New Disbursement form", async () => {
    const user = userEvent.setup();
    await open("/disbursements");
    await user.click(await screen.findByRole("button", { name: "New Disbursement" }));
    await screen.findByRole("form", { name: "New Disbursement" });
    await expectNoViolations();
  });

  it("Disbursements: details with the Proof of Payment step", async () => {
    const user = userEvent.setup();
    await open(`/disbursements?d=${disbursementId(1)}`);
    const details = await screen.findByRole("region", { name: "Disbursement details" });
    await user.click(await within(details).findByRole("button", { name: "Upload Proof of Payment" }));
    await screen.findByRole("region", { name: "Upload Proof of Payment" });
    await expectNoViolations();
  });

  it("Disbursements: details with the Reversal form and the audit chain", async () => {
    const user = userEvent.setup();
    await open(`/disbursements?d=${disbursementId(4)}`);
    const details = await screen.findByRole("region", { name: "Disbursement details" });
    await user.click(await within(details).findByRole("button", { name: "Create Reversal" }));
    await screen.findByRole("region", { name: "Create Reversal" });
    await expectNoViolations();
  });

  it("Disbursements: Staff view", async () => {
    await open(`/disbursements?d=${disbursementId(4)}`, "COLLECTION_CENTER_STAFF");
    await screen.findByText("Only a Collection Center Admin can change a Disbursement");
    await expectNoViolations();
  });

  it("Farmer Portal login", async () => {
    renderApp("/portal/login");
    await screen.findByRole("heading", { level: 1 });
    await expectNoViolations();
  });

  it("Farmer Portal shell", async () => {
    seedPortalSession();
    renderApp("/portal/dashboard");
    await screen.findByRole("heading", { name: "Your dashboard" });
    await expectNoViolations();
  });

  it("Farmer Portal dashboard: loaded", async () => {
    seedPortalSession();
    renderApp("/portal/dashboard");
    await screen.findByRole("figure", { name: "Earned and paid per month" });
    await expectNoViolations();
  });

  it("Farmer Portal dashboard: empty", async () => {
    seedPortalSession(60 * 60 * 1000, "mock-farmer-token-2");
    renderApp("/portal/dashboard");
    await screen.findByText(/No deliveries yet/);
    await expectNoViolations();
  });

  it("Farmer Portal dashboard: error", async () => {
    server.use(
      http.get("*/api/v1/portal/dashboard", () =>
        HttpResponse.json({ success: false, error: "x" }, { status: 500 }),
      ),
    );
    seedPortalSession();
    renderApp("/portal/dashboard");
    await screen.findByRole("button", { name: "Try again" });
    await expectNoViolations();
  });

  it("Farmer Portal receipts: loaded", async () => {
    seedPortalSession();
    renderApp("/portal/receipts");
    await screen.findByText("Page 1 of 3");
    await expectNoViolations();
  });

  it("Farmer Portal receipts: empty", async () => {
    seedPortalSession(60 * 60 * 1000, "mock-farmer-token-2");
    renderApp("/portal/receipts");
    await screen.findByText(/You have no receipts yet/);
    await expectNoViolations();
  });

  it("Farmer Portal inquiries: replied and open Inquiries", async () => {
    seedPortalSession();
    renderApp("/portal/inquiries");
    await screen.findByText("Please check my receipt from 20 July.");
    await expectNoViolations();
  });

  it("Farmer Portal inquiries: validation error showing", async () => {
    const user = userEvent.setup();
    seedPortalSession();
    renderApp("/portal/inquiries");
    await user.click(await screen.findByRole("button", { name: "Send Inquiry" }));
    await screen.findByText("Write your question first.");
    await expectNoViolations();
  });

  it("Aggregator login", async () => {
    renderApp("/aggregator/login");
    await screen.findByRole("heading", { level: 1 });
    await expectNoViolations();
  });

  it("Aggregator shell", async () => {
    seedAggregatorSession();
    renderApp("/aggregator/dashboard");
    await screen.findByRole("heading", { name: "Network overview" });
    await expectNoViolations();
  });

  it("Aggregator dashboard, loaded", async () => {
    seedAggregatorSession();
    renderApp("/aggregator/dashboard");
    await screen.findByRole("table");
    await expectNoViolations();
  });

  it("Aggregator dashboard, empty period", async () => {
    server.use(
      ...["volume", "quality", "payouts"].map((kind) =>
        http.get(`*/api/v1/aggregate/${kind}`, () =>
          HttpResponse.json({
            success: true,
            data: {
              period: { from: "2026-11-01", to: "2026-11-30" },
              ...(kind === "volume" ? { totalVolumeLiters: 0 } : {}),
              ...(kind === "quality" ? { averageFatPercent: null, averageSnfPercent: null } : {}),
              ...(kind === "payouts" ? { earnedAmount: 0, paidAmount: 0, reversedAmount: 0 } : {}),
              centers: [
                {
                  collectionCenterId: "empty-1",
                  name: "Quiet Center",
                  region: "Uva",
                  ...(kind === "volume" ? { totalVolumeLiters: 0 } : {}),
                  ...(kind === "quality" ? { averageFatPercent: null, averageSnfPercent: null } : {}),
                  ...(kind === "payouts" ? { earnedAmount: 0, paidAmount: 0, reversedAmount: 0 } : {}),
                },
              ],
            },
            error: null,
            meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
          }),
        ),
      ),
    );
    seedAggregatorSession();
    renderApp("/aggregator/dashboard");
    await screen.findByText("No milk was recorded in this period.");
    await expectNoViolations();
  });

  it("/403", async () => {
    renderApp("/403");
    await screen.findByRole("heading", { name: "Access denied" });
    await expectNoViolations();
  });

  it("/404", async () => {
    renderApp("/no-such-page");
    await screen.findByRole("heading", { level: 1 });
    await expectNoViolations();
  });
});
