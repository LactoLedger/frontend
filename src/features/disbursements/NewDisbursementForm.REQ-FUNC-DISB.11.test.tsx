import { screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MOCK_CENTER, db } from "../../mocks/mockDb";
import { server } from "../../mocks/server";
import {
  chooseFarmer,
  FARMER_NO_BANK,
  FARMER_OTHER,
  formRegion,
  openDisbursements,
  recordRequests,
  spyOn,
} from "./testUtils";

const CREATE = "*/api/v1/disbursements";
const CENTERS = "*/api/v1/collection-centers";
let recorder: ReturnType<typeof recordRequests>;
beforeEach(() => {
  recorder = recordRequests();
});
afterEach(() => recorder.stop());

const centerReply = (extra: Record<string, unknown>) =>
  HttpResponse.json({ success: true, data: [{ ...MOCK_CENTER, ...extra }], error: null, meta: null });

// GET overrides are installed after the list has rendered, before the form opens.
async function openForm(overrides: () => void = () => undefined) {
  const user = await openDisbursements();
  const button = await screen.findByRole("button", { name: "New Disbursement" });
  overrides();
  await user.click(button);
  return { user, form: formRegion() };
}

async function fillCash(user: Awaited<ReturnType<typeof openForm>>["user"], form: HTMLElement, amount: string) {
  await chooseFarmer(user, form, FARMER_NO_BANK.mobileNumber);
  const cash = within(form).getByRole("radio", { name: "Cash" });
  await waitFor(() => expect(cash).toBeEnabled());
  await user.click(cash);
  await user.type(within(form).getByLabelText("Amount"), amount);
}

const submit = (form: HTMLElement) => within(form).getByRole("button", { name: "Record Disbursement" });

describe("New Disbursement cadence (REQ-FUNC-DISB.11)", () => {
  it("REQ-FUNC-DISB.11: the frequency is locked to the Center's MONTHLY and MONTHLY is sent", async () => {
    db.disbursementFrequency = "MONTHLY";
    const calls = spyOn("post", CREATE);
    const { user, form } = await openForm();
    await waitFor(() => expect(within(form).getByRole("radio", { name: "Monthly" })).toBeChecked());
    expect(within(form).getByRole("radio", { name: "Monthly" })).toBeDisabled();
    expect(within(form).getByRole("radio", { name: "Weekly" })).toBeDisabled();
    await fillCash(user, form, "10");
    await user.click(submit(form));
    await screen.findByText(/Disbursement recorded for 10/);
    expect((calls[0].json as { frequencyContext: string }).frequencyContext).toBe("MONTHLY");
  });

  it("REQ-FUNC-DISB.11: a failed load shows a message, sends no POST, and Try again recovers", async () => {
    const calls = spyOn("post", CREATE);
    const { user, form } = await openForm(() => server.use(http.get(CENTERS, () => HttpResponse.error())));
    expect(await within(form).findByText("Could not load the payment frequency.")).toBeInTheDocument();
    await fillCash(user, form, "10");
    await user.click(submit(form));
    expect(calls).toHaveLength(0);

    server.use(http.get(CENTERS, () => centerReply({ disbursementFrequency: "WEEKLY" })));
    await user.click(within(form).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(within(form).getByRole("radio", { name: "Weekly" })).toBeChecked());
    expect(within(form).queryByText("Could not load the payment frequency.")).not.toBeInTheDocument();
    await user.click(submit(form));
    await screen.findByText(/Disbursement recorded for 10/);
    expect(calls).toHaveLength(1);
  });

  it("REQ-FUNC-DISB.11: a missing frequency field behaves like a failed load", async () => {
    const calls = spyOn("post", CREATE);
    const { user, form } = await openForm(() => server.use(http.get(CENTERS, () => centerReply({}))));
    expect(await within(form).findByText("Could not load the payment frequency.")).toBeInTheDocument();
    await fillCash(user, form, "10");
    await user.click(submit(form));
    expect(calls).toHaveLength(0);
    expect(within(form).getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("REQ-FUNC-DISB.11: a cadence changed after load gives the changed message; the second save succeeds", async () => {
    const { user, form } = await openForm();
    await waitFor(() => expect(within(form).getByRole("radio", { name: "Weekly" })).toBeChecked());
    await fillCash(user, form, "10");
    db.disbursementFrequency = "MONTHLY";
    await user.click(submit(form));
    expect(
      await within(form).findByText(
        "The payment frequency of this Collection Center has changed. Check it and save again.",
      ),
    ).toBeInTheDocument();
    await waitFor(() => expect(within(form).getByRole("radio", { name: "Monthly" })).toBeChecked());
    expect(within(form).getByLabelText("Amount")).toHaveValue("10");
    expect(within(form).getByRole("radio", { name: "Cash" })).toBeChecked();
    await user.click(submit(form));
    await screen.findByText(/Disbursement recorded for 10/);
  });

  it("REQ-FUNC-DISB.11: a BANK 400 with a still-eligible Farmer shows the generic message", async () => {
    const bankFarmer = db.farmers.find((f) => f.farmerId === FARMER_OTHER.farmerId)!;
    bankFarmer.bankName = "Demo Bank";
    bankFarmer.accountNumber = "12345678901";
    bankFarmer.accountHolderName = "Holder";
    const { user, form } = await openForm(() =>
      server.use(http.post(CREATE, () => HttpResponse.json({ success: false, error: "Invalid request" }, { status: 400 }))),
    );
    await chooseFarmer(user, form, FARMER_OTHER.mobileNumber);
    const bank = within(form).getByRole("radio", { name: "Bank" });
    await waitFor(() => expect(bank).toBeEnabled());
    await user.click(bank);
    await user.type(within(form).getByLabelText("Amount"), "10");
    await user.click(submit(form));
    expect(
      await within(form).findByText("Not saved. Check your entries and try again. Your entries are kept."),
    ).toBeInTheDocument();
    expect(within(form).queryByText("This Farmer cannot be paid by bank yet")).not.toBeInTheDocument();
  });
});
