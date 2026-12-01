import { screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "../../mocks/mockDb";
import { server } from "../../mocks/server";
import { currentLocation } from "../../test/renderApp";
import { todayLocalIsoDate } from "./disbursementValidation";
import {
  chooseFarmer,
  FARMER_NO_BANK,
  FARMER_OTHER,
  formRegion,
  openDisbursements,
  recordRequests,
  setOnline,
  spyOn,
  UUID_V4,
} from "./testUtils";

const CREATE = "*/api/v1/disbursements";
let recorder: ReturnType<typeof recordRequests>;
beforeEach(() => {
  recorder = recordRequests();
});
afterEach(() => {
  recorder.stop();
  setOnline(true);
});

async function openForm(role = "COLLECTION_CENTER_ADMIN") {
  const user = await openDisbursements(role);
  await user.click(await screen.findByRole("button", { name: "New Disbursement" }));
  return { user, form: formRegion() };
}

async function fillCash(user: Awaited<ReturnType<typeof openForm>>["user"], form: HTMLElement, amount: string) {
  await chooseFarmer(user, form, FARMER_NO_BANK.mobileNumber);
  const cash = within(form).getByRole("radio", { name: "Cash" });
  await waitFor(() => expect(cash).toBeEnabled());
  await user.click(cash);
  await user.type(within(form).getByLabelText("Amount"), amount);
  await waitFor(() => expect(within(form).getByRole("radio", { name: "Weekly" })).toBeChecked());
}

describe("New Disbursement form (REQ-FUNC-DISB.1, .2)", () => {
  it("REQ-FUNC-DISB.1: Staff do not see the New Disbursement button or form", async () => {
    await openDisbursements("COLLECTION_CENTER_STAFF");
    await screen.findByText("Proof of Payment needed", { selector: "span" });
    expect(screen.queryByRole("button", { name: "New Disbursement" })).not.toBeInTheDocument();
    expect(screen.queryByRole("form", { name: "New Disbursement" })).not.toBeInTheDocument();
  });

  it("REQ-FUNC-DISB.1: says LactoLedger does not send money (Invariant 10)", async () => {
    const { form } = await openForm();
    expect(
      within(form).getByText("Record a payment you have already made. LactoLedger does not send money."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/transaction|wallet|customer|gateway/i)).not.toBeInTheDocument();
  });

  it("REQ-FUNC-DISB.1: method has no preselection; the date defaults to the local date", async () => {
    const { form } = await openForm();
    for (const name of ["Bank", "Cash"]) {
      expect(within(form).getByRole("radio", { name })).not.toBeChecked();
    }
    await waitFor(() => expect(within(form).getByRole("radio", { name: "Weekly" })).toBeChecked());
    expect(within(form).getByLabelText("Date of payment")).toHaveValue(todayLocalIsoDate(new Date()));
    expect(within(form).getByLabelText("Amount")).toHaveValue("");
    expect(within(form).getByText("How often this Collection Center pays Farmers")).toBeInTheDocument();
    // Radios stay disabled until a Farmer is chosen and the eligibility is loaded.
    expect(within(form).getByRole("radio", { name: "Cash" })).toBeDisabled();
  });

  it("REQ-FUNC-DISB.2: a Farmer with no bank details gets BANK disabled and CASH available", async () => {
    const { user, form } = await openForm();
    await chooseFarmer(user, form, FARMER_NO_BANK.mobileNumber);
    await waitFor(() => expect(within(form).getByRole("radio", { name: "Cash" })).toBeEnabled());
    expect(within(form).getByRole("radio", { name: "Bank" })).toBeDisabled();
    expect(within(form).getByText(/Add bank details first/)).toBeInTheDocument();
    expect(within(form).getByRole("link", { name: "Open this Farmer" })).toHaveAttribute(
      "href",
      `/farmers?farmer=${FARMER_NO_BANK.farmerId}`,
    );
  });

  it("REQ-FUNC-DISB.2: selecting a bank-eligible Farmer enables BANK", async () => {
    const bankFarmer = db.farmers.find((f) => f.farmerId === FARMER_OTHER.farmerId)!;
    bankFarmer.bankName = "Demo Bank";
    bankFarmer.accountNumber = "12345678901";
    bankFarmer.accountHolderName = "Holder";
    const { user, form } = await openForm();
    await chooseFarmer(user, form, FARMER_OTHER.mobileNumber);
    await waitFor(() => expect(within(form).getByRole("radio", { name: "Bank" })).toBeEnabled());
    expect(within(form).queryByText(/Add bank details first/)).not.toBeInTheDocument();
  });

  it("REQ-FUNC-DISB.2: shows the balance exactly as received and 'Balance not available' when it cannot be read", async () => {
    const { user, form } = await openForm();
    await chooseFarmer(user, form, FARMER_NO_BANK.mobileNumber);
    expect(await within(form).findByText("Current balance: 12345.50")).toBeInTheDocument();

    server.use(http.get("*/api/v1/farmers/:id/ledger", () => HttpResponse.json({ success: false, error: "x" }, { status: 404 })));
    await user.click(within(form).getByRole("button", { name: "Change" }));
    await chooseFarmer(user, form, FARMER_OTHER.mobileNumber);
    expect(await within(form).findByText("Balance not available")).toBeInTheDocument();
    // carry on: CASH is still usable
    await waitFor(() => expect(within(form).getByRole("radio", { name: "Cash" })).toBeEnabled());
  });

  it("REQ-FUNC-DISB.2: if the eligibility cannot be loaded, says so and keeps BANK disabled", async () => {
    server.use(http.get("*/api/v1/farmers/:id", () => HttpResponse.error()));
    const { user, form } = await openForm();
    await chooseFarmer(user, form, FARMER_NO_BANK.mobileNumber);
    expect(await within(form).findByText(/could not check this Farmer's bank details/)).toBeInTheDocument();
    expect(within(form).getByRole("radio", { name: "Bank" })).toBeDisabled();
    expect(within(form).getByRole("radio", { name: "Cash" })).toBeEnabled();
  });

  it("REQ-FUNC-DISB.1: inline errors under the offending fields, first invalid field focused, no request sent", async () => {
    const calls = spyOn("post", CREATE);
    const { user, form } = await openForm();
    await user.click(within(form).getByRole("button", { name: "Record Disbursement" }));
    expect(within(form).getByText("Choose a Farmer.")).toBeInTheDocument();
    expect(within(form).getByText("Choose Bank or Cash.")).toBeInTheDocument();
    expect(within(form).getByLabelText("Amount")).toHaveAccessibleDescription(
      "Enter the amount, more than 0, with at most 2 digits after the dot.",
    );
    expect(within(form).getByRole("combobox")).toHaveFocus();
    expect(calls).toHaveLength(0);

    // live revalidation after the first error
    await user.type(within(form).getByLabelText("Amount"), "12.345");
    expect(within(form).getByLabelText("Amount")).toHaveAccessibleDescription(/at most 2 digits/);
    await user.clear(within(form).getByLabelText("Amount"));
    await user.type(within(form).getByLabelText("Amount"), "12.34");
    expect(within(form).getByLabelText("Amount")).not.toHaveAccessibleDescription(/at most 2 digits/);
  });

  it("REQ-FUNC-DISB.1: refuses a date that does not exist, with no request", async () => {
    const calls = spyOn("post", CREATE);
    const { user, form } = await openForm();
    await fillCash(user, form, "10");
    const date = within(form).getByLabelText("Date of payment");
    // a date input ignores typed text it cannot parse, so set the value the way a browser would
    await user.clear(date);
    await user.type(date, "2026-02-30");
    await user.click(within(form).getByRole("button", { name: "Record Disbursement" }));
    expect(calls).toHaveLength(0);
  });

  it("REQ-FUNC-DISB.1: 201 sends the five SRS fields and one Idempotency-Key, then shows the proof step", async () => {
    const calls = spyOn("post", CREATE);
    const { user, form } = await openForm();
    await fillCash(user, form, "150.50");
    await user.click(within(form).getByRole("button", { name: "Record Disbursement" }));

    expect(await screen.findByText(/Disbursement recorded for 150.5/)).toBeInTheDocument();
    expect(await screen.findByText("The Farmer's balance changes only after the Proof of Payment is uploaded.")).toBeInTheDocument();
    expect(calls).toHaveLength(1);
    expect(calls[0].json).toEqual({
      farmerId: FARMER_NO_BANK.farmerId,
      method: "CASH",
      amount: 150.5,
      date: todayLocalIsoDate(new Date()),
      frequencyContext: "WEEKLY",
    });
    expect(calls[0].key).toMatch(UUID_V4);
    expect(db.createdCount).toBe(1);
    // Invariant 8: no Collection Center id in any URL or body.
    for (const request of recorder.seen) expect(request.url.toLowerCase()).not.toContain("collectioncenter");
    expect(JSON.stringify(calls[0].json)).not.toContain("mock-center-1");
    // The new record is listed and still needs its Proof of Payment.
    await waitFor(() => expect(screen.getAllByText("Proof of Payment needed").length).toBeGreaterThan(1));
  });

  it("REQ-FUNC-DISB.1: 409 shows the server message under Amount and creates nothing", async () => {
    const { user, form } = await openForm();
    await fillCash(user, form, "999999");
    await user.click(within(form).getByRole("button", { name: "Record Disbursement" }));
    expect(
      await within(form).findByText("Disbursement amount exceeds available Ledger balance"),
    ).toBeInTheDocument();
    expect(db.createdCount).toBe(0);
    expect(within(form).getByLabelText("Amount")).toHaveValue("999999"); // values are kept
  });

  it("REQ-FUNC-DISB.2: 400 on BANK shows 'This Farmer cannot be paid by bank yet' on the method", async () => {
    const bankFarmer = db.farmers.find((f) => f.farmerId === FARMER_OTHER.farmerId)!;
    bankFarmer.accountNumber = "12345678901";
    server.use(
      http.post(CREATE, () => {
        // The Farmer lost the bank details after the form loaded them.
        bankFarmer.accountNumber = null;
        return HttpResponse.json({ success: false, error: "Farmer is not eligible for Bank Disbursement" }, { status: 400 });
      }),
    );
    const { user, form } = await openForm();
    await chooseFarmer(user, form, FARMER_OTHER.mobileNumber);
    const bank = within(form).getByRole("radio", { name: "Bank" });
    await waitFor(() => expect(bank).toBeEnabled());
    await user.click(bank);
    await user.type(within(form).getByLabelText("Amount"), "10");
    await user.click(within(form).getByRole("button", { name: "Record Disbursement" }));
    expect(await within(form).findByText("This Farmer cannot be paid by bank yet")).toBeInTheDocument();
  });

  it("REQ-FUNC-DISB.1: a 403 is shown inline", async () => {
    server.use(http.post(CREATE, () => HttpResponse.json({ success: false, error: "no" }, { status: 403 })));
    const { user, form } = await openForm();
    await fillCash(user, form, "10");
    await user.click(within(form).getByRole("button", { name: "Record Disbursement" }));
    expect(await within(form).findByText(/Only a Collection Center Admin can record a Disbursement/)).toBeInTheDocument();
  });

  it("REQ-FUNC-DISB.1: a double tap sends one request", async () => {
    let posts = 0;
    server.use(
      http.post(CREATE, async () => {
        posts += 1;
        await new Promise((resolve) => setTimeout(resolve, 80));
        return HttpResponse.json(
          { success: true, data: { disbursementId: "x1", farmerId: FARMER_NO_BANK.farmerId, method: "CASH", amount: 10, status: "INITIATED" }, error: null, meta: null },
          { status: 201 },
        );
      }),
    );
    const { user, form } = await openForm();
    await fillCash(user, form, "10");
    await user.dblClick(within(form).getByRole("button", { name: "Record Disbursement" }));
    await screen.findByText(/Disbursement recorded for 10/);
    expect(posts).toBe(1);
  });

  it("REQ-FUNC-DISB.1: lost response, then retry reuses the SAME Idempotency-Key and creates exactly one record", async () => {
    const calls = spyOn("post", CREATE);
    const { user, form } = await openForm();
    await fillCash(user, form, "888888"); // documented mock switch: saved, then the connection drops
    await user.click(within(form).getByRole("button", { name: "Record Disbursement" }));

    expect(
      await within(form).findByText("We could not confirm that this was saved. Check the list before trying again."),
    ).toBeInTheDocument();
    await waitFor(() => expect(currentLocation()).toContain(`farmer=${FARMER_NO_BANK.farmerId}`)); // list filtered to that Farmer
    expect(within(form).getByLabelText("Amount")).toHaveValue("888888"); // values kept

    await user.click(within(form).getByRole("button", { name: "Record Disbursement" }));
    await screen.findByText(/Disbursement recorded for 888888/);
    expect(calls).toHaveLength(2);
    expect(calls[0].key).toMatch(UUID_V4);
    expect(calls[1].key).toBe(calls[0].key);
    expect(db.createdCount).toBe(1);
  });

  it("REQ-FUNC-DISB.1: changed values after an unknown outcome get a NEW key", async () => {
    const calls = spyOn("post", CREATE);
    const { user, form } = await openForm();
    await fillCash(user, form, "888888");
    await user.click(within(form).getByRole("button", { name: "Record Disbursement" }));
    await within(form).findByText(/We could not confirm that this was saved/);
    await user.clear(within(form).getByLabelText("Amount"));
    await user.type(within(form).getByLabelText("Amount"), "20");
    await user.click(within(form).getByRole("button", { name: "Record Disbursement" }));
    await screen.findByText(/Disbursement recorded for 20/);
    expect(calls).toHaveLength(2);
    expect(calls[1].key).not.toBe(calls[0].key);
  });

  it("REQ-FUNC-DISB.1: a definitive 4xx makes the next attempt a new intent (new key)", async () => {
    const calls = spyOn("post", CREATE);
    const { user, form } = await openForm();
    await fillCash(user, form, "999999"); // 409
    await user.click(within(form).getByRole("button", { name: "Record Disbursement" }));
    await within(form).findByText("Disbursement amount exceeds available Ledger balance");
    await user.click(within(form).getByRole("button", { name: "Record Disbursement" }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1].key).not.toBe(calls[0].key);
  });

  it("REQ-NF-RELY-5.1: offline disables the form; loaded data stays visible", async () => {
    const { user, form } = await openForm();
    await chooseFarmer(user, form, FARMER_NO_BANK.mobileNumber);
    setOnline(false);
    expect(screen.getByText(/You are offline/)).toBeInTheDocument();
    expect(within(form).getByRole("button", { name: "Record Disbursement" })).toBeDisabled();
    expect(within(form).getByLabelText("Amount")).toBeDisabled();
    expect(screen.getAllByText("Confirmed").length).toBeGreaterThan(0); // list still visible
  });

  it("REQ-FUNC-DISB.1: the New Disbursement button is disabled offline", async () => {
    await openDisbursements();
    await screen.findByRole("button", { name: "New Disbursement" });
    setOnline(false);
    expect(screen.getByRole("button", { name: "New Disbursement" })).toBeDisabled();
  });
});
