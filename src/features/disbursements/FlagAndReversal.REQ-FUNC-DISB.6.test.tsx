import { screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createReversal } from "../../api/disbursementsApi";
import { db, disbursementId } from "../../mocks/mockDb";
import { server } from "../../mocks/server";
import { currentLocation } from "../../test/renderApp";
import { formatTime } from "../farmers/management/labels";
import { REASON_MAX } from "./disbursementValidation";
import {
  openDisbursements,
  pdfFile,
  recordRequests,
  setOnline,
  spyOn,
  stubObjectUrls,
  UUID_V4,
} from "./testUtils";

// Seeded records: 1 INITIATED, 2 PROOF_UPLOADED, 3 CONFIRMED, 4 DISPUTED (2500), 5 FLAGGED ("300.00"),
// 6 DISPUTED and already reversed by 7, 7 CONFIRMED Reversal of 6.
const FLAG = "*/api/v1/disbursements/:id/flag";
const REVERSAL = "*/api/v1/disbursements/:id/reversal";
let recorder: ReturnType<typeof recordRequests>;
let urls: ReturnType<typeof stubObjectUrls>;
beforeEach(() => {
  recorder = recordRequests();
  urls = stubObjectUrls();
});
afterEach(() => {
  recorder.stop();
  urls.restore();
  setOnline(true);
});

async function openDetail(n: number, role = "COLLECTION_CENTER_ADMIN", extra = "") {
  const user = await openDisbursements(role, `/disbursements?d=${disbursementId(n)}${extra}`);
  const details = await screen.findByRole("region", { name: "Disbursement details" });
  await within(details).findByRole("heading", { name: `Disbursement ${disbursementId(n).slice(0, 8)}` });
  return { user, details };
}

const buttons = (details: HTMLElement) =>
  within(details)
    .queryAllByRole("button")
    .map((b) => b.textContent);

describe("which actions each status and role allows (REQ-FUNC-DISB.6, .7)", () => {
  it.each([
    [1, ["Upload Proof of Payment"]],
    [2, []],
    [3, ["Flag this Disbursement"]],
    [4, ["Create Reversal"]],
    [5, ["Create Reversal"]],
    [6, []], // already has a Reversal: no second Reversal action
    [7, []], // a Reversal record cannot be flagged (assumption)
  ])("REQ-FUNC-DISB.6: record %i offers %j", async (n, expected) => {
    const { details } = await openDetail(n);
    const actions = buttons(details).filter(
      (text) => text && !["Close details", "Show this Farmer's history"].includes(text),
    );
    expect(actions).toEqual(expected);
  });

  it.each([3, 4, 5])("REQ-FUNC-DISB.6: Staff get no action on record %i, only the explanation", async (n) => {
    const { details } = await openDetail(n, "COLLECTION_CENTER_STAFF");
    expect(within(details).getByText("Only a Collection Center Admin can change a Disbursement")).toBeInTheDocument();
    expect(within(details).queryByRole("button", { name: /Flag|Reversal|Upload/ })).not.toBeInTheDocument();
  });
});

describe("Flag (REQ-FUNC-DISB.6)", () => {
  async function startFlag() {
    const { user, details } = await openDetail(3);
    await user.click(within(details).getByRole("button", { name: "Flag this Disbursement" }));
    const form = within(details).getByRole("region", { name: "Flag this Disbursement" });
    return { user, details, form };
  }

  it("requires a reason, shows the remaining count, and asks twice", async () => {
    const calls = spyOn("post", FLAG);
    const { user, form } = await startFlag();
    expect(within(form).getByText(`${REASON_MAX} characters left`)).toBeInTheDocument();
    await user.click(within(form).getByRole("button", { name: "Flag this Disbursement" }));
    expect(within(form).getByLabelText("Reason for the dispute")).toHaveAccessibleDescription("Write the reason for the dispute.");
    expect(calls).toHaveLength(0);

    await user.type(within(form).getByLabelText("Reason for the dispute"), "Wrong Farmer");
    expect(within(form).getByText(`${REASON_MAX - 12} characters left`)).toBeInTheDocument();
    await user.click(within(form).getByRole("button", { name: "Flag this Disbursement" }));
    expect(
      within(form).getByText("This marks the Disbursement as disputed. It does not change the amount or the Ledger."),
    ).toBeInTheDocument();
    expect(calls).toHaveLength(0);

    await user.click(within(form).getByRole("button", { name: "Yes, flag it" }));
    expect(await screen.findByText(/Flagged\. This Disbursement is now Disputed\./)).toBeInTheDocument();
    expect(calls).toHaveLength(1);
    expect(calls[0].json).toEqual({ reason: "Wrong Farmer" });
    expect(db.disbursements[2].status).toBe("DISPUTED");
    // the record shows the new status and the reason
    const details = screen.getByRole("region", { name: "Disbursement details" });
    expect(within(details).getByText("Disputed", { selector: "span" })).toBeInTheDocument();
    expect(within(details).getAllByText("Wrong Farmer").length).toBeGreaterThan(0);
    expect(within(details).getByRole("button", { name: "Create Reversal" })).toBeInTheDocument();
    expect(within(details).queryByRole("button", { name: "Flag this Disbursement" })).not.toBeInTheDocument();
  });

  it("refuses a reason over 500 characters", async () => {
    const calls = spyOn("post", FLAG);
    const { user, form } = await startFlag();
    await user.click(within(form).getByLabelText("Reason for the dispute"));
    await user.paste("x".repeat(REASON_MAX + 1));
    await user.click(within(form).getByRole("button", { name: "Flag this Disbursement" }));
    expect(within(form).getByLabelText("Reason for the dispute")).toHaveAccessibleDescription(/500 characters or fewer/);
    expect(calls).toHaveLength(0);
  });

  it("REQ-FUNC-DISB.6: 400 (bad reason) says so and keeps the reason", async () => {
    server.use(http.post(FLAG, () => HttpResponse.json({ success: false, error: "x" }, { status: 400 })));
    const { user, form } = await startFlag();
    await user.type(within(form).getByLabelText("Reason for the dispute"), "Bad one");
    await user.click(within(form).getByRole("button", { name: "Flag this Disbursement" }));
    await user.click(within(form).getByRole("button", { name: "Yes, flag it" }));
    expect(
      await within(form).findByText("The server did not accept the reason. Check it and try again."),
    ).toBeInTheDocument();
    expect(within(form).getByLabelText("Reason for the dispute")).toHaveValue("Bad one");
  });

  it("REQ-FUNC-DISB.6: after flagging, the dispute reason survives and the override is gone after a reload", async () => {
    const { user, form } = await startFlag();
    await user.type(within(form).getByLabelText("Reason for the dispute"), "Kept reason");
    await user.click(within(form).getByRole("button", { name: "Flag this Disbursement" }));
    await user.click(within(form).getByRole("button", { name: "Yes, flag it" }));
    const details = screen.getByRole("region", { name: "Disbursement details" });
    expect(await within(details).findByText("Kept reason", { selector: "dd" })).toBeInTheDocument();
    // the reloaded list replaced the session override: the list row still shows the new status
    await waitFor(() => expect(screen.getAllByText("Disputed", { selector: "span" }).length).toBeGreaterThan(1));
    expect(within(details).getByText("Kept reason", { selector: "dd" })).toBeInTheDocument();
  });

  it("409 (no longer CONFIRMED): reloads the record and says what it is now", async () => {
    const { user, form } = await startFlag();
    db.disbursements[2].status = "DISPUTED";
    await user.type(within(form).getByLabelText("Reason for the dispute"), "Late flag");
    await user.click(within(form).getByRole("button", { name: "Flag this Disbursement" }));
    await user.click(within(form).getByRole("button", { name: "Yes, flag it" }));
    expect(await within(form).findByText(/cannot be flagged now. It is: Disputed/)).toBeInTheDocument();
    expect(within(form).getByLabelText("Reason for the dispute")).toHaveValue("Late flag");
  });

  it("unknown outcome: reloads the record and asks the Admin to check before trying again", async () => {
    server.use(
      http.post(FLAG, () => {
        db.disbursements[2].status = "DISPUTED";
        db.disbursements[2].disputeReason = "Saved before the loss";
        return HttpResponse.error();
      }),
    );
    const { user, form } = await startFlag();
    await user.type(within(form).getByLabelText("Reason for the dispute"), "Saved before the loss");
    await user.click(within(form).getByRole("button", { name: "Flag this Disbursement" }));
    await user.click(within(form).getByRole("button", { name: "Yes, flag it" }));
    expect(
      await screen.findByText("We could not confirm the flag. Check the status of this Disbursement before trying again."),
    ).toBeInTheDocument();
    const details = screen.getByRole("region", { name: "Disbursement details" });
    await waitFor(() => expect(within(details).getByText("Disputed", { selector: "span" })).toBeInTheDocument());
    expect(recorder.seen.filter((r) => r.url.includes("/flag"))).toHaveLength(1); // no automatic retry
  });

  it.each([
    [403, /Only a Collection Center Admin of this Disbursement's Collection Center can flag it/],
    [404, /This Disbursement was not found/],
  ])("shows a %i inline", async (status, message) => {
    server.use(http.post(FLAG, () => HttpResponse.json({ success: false, error: "x" }, { status })));
    const { user, form } = await startFlag();
    await user.type(within(form).getByLabelText("Reason for the dispute"), "Reason");
    await user.click(within(form).getByRole("button", { name: "Flag this Disbursement" }));
    await user.click(within(form).getByRole("button", { name: "Yes, flag it" }));
    expect(await within(form).findByText(message)).toBeInTheDocument();
  });

  it("offline disables the Flag form while the record stays visible", async () => {
    const { user, details, form } = await startFlag();
    setOnline(false);
    expect(within(form).getByRole("button", { name: "Flag this Disbursement" })).toBeDisabled();
    expect(within(form).getByLabelText("Reason for the dispute")).toBeDisabled();
    expect(within(details).getByText("Confirmed", { selector: "span" })).toBeInTheDocument();
    void user;
  });
});

describe("Reversal (REQ-FUNC-DISB.7, .9, .10)", () => {
  async function startReversal(n = 4) {
    const { user, details } = await openDetail(n);
    await user.click(within(details).getByRole("button", { name: "Create Reversal" }));
    const form = within(details).getByRole("region", { name: "Create Reversal" });
    return { user, details, form };
  }

  it("prefills the reason, shows the original amount as received, and needs a reason and a file", async () => {
    const calls = spyOn("post", REVERSAL);
    const { user, form } = await startReversal(4);
    expect(within(form).getByLabelText("Reason for the Reversal")).toHaveValue("Paid the wrong Farmer.");
    expect(within(form).getByText("This will add 2500 back to the Farmer's balance. It cannot be undone.")).toBeInTheDocument();

    await user.clear(within(form).getByLabelText("Reason for the Reversal"));
    await user.click(within(form).getByRole("button", { name: "Create Reversal" }));
    expect(within(form).getByLabelText("Reason for the Reversal")).toHaveAccessibleDescription("Write the reason for the Reversal.");
    expect(within(form).getByText("Choose the justification file first.")).toBeInTheDocument();
    expect(within(form).queryByRole("group", { name: "Confirm Reversal" })).not.toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it("shows a string amount unchanged (no rounding, no currency)", async () => {
    const { form } = await startReversal(5);
    expect(within(form).getByText("This will add 300.00 back to the Farmer's balance. It cannot be undone.")).toBeInTheDocument();
  });

  it("refuses a justification file of the wrong type, with no request", async () => {
    const calls = spyOn("post", REVERSAL);
    const { user, form } = await startReversal(4);
    await user.upload(
      within(form).getByLabelText("Choose a file"),
      new File([new Uint8Array([0x4d, 0x5a, 0, 0, 0, 0, 0, 0])], "x.pdf", { type: "application/pdf" }),
    );
    expect(await within(form).findByText("Choose a PDF, JPEG or PNG file.")).toBeInTheDocument();
    await user.click(within(form).getByRole("button", { name: "Create Reversal" }));
    expect(calls).toHaveLength(0);
  });

  it("creates the Reversal after a two-step confirm and shows both records linked, with no second Reversal action", async () => {
    const calls = spyOn("post", REVERSAL);
    const { user, details, form } = await startReversal(4);
    await user.upload(within(form).getByLabelText("Choose a file"), pdfFile());
    await within(form).findByText(/PDF document/);
    await user.click(within(form).getByRole("button", { name: "Create Reversal" }));
    expect(calls).toHaveLength(0); // the second step comes first
    await user.click(within(form).getByRole("button", { name: "Yes, create Reversal" }));

    expect(await screen.findByText(/Reversal created\. It is linked to this Disbursement/)).toBeInTheDocument();
    expect(calls).toHaveLength(1);
    expect(calls[0].contentType).toMatch(/^multipart\/form-data; boundary=/);
    expect(calls[0].key).toMatch(UUID_V4);
    expect(db.createdCount).toBe(1);

    const chain = within(details).getByRole("list", { name: "Audit chain" });
    expect(within(chain).getByText(/Original Disbursement 00000004: 2500, Disputed/)).toBeInTheDocument();
    expect(within(chain).getByText("Dispute reason: Paid the wrong Farmer.")).toBeInTheDocument();
    expect(within(chain).getByText(/Reversal ddddd101: 2500, Confirmed/)).toBeInTheDocument();
    expect(within(details).queryByRole("button", { name: "Create Reversal" })).not.toBeInTheDocument();

    // the list shows the link in both directions
    await waitFor(() => expect(screen.getByText("Reverses 00000004")).toBeInTheDocument());
    expect(screen.getAllByText("Reversed by ddddd101").length).toBeGreaterThan(0);
  });

  it("a double tap on Yes, create Reversal yields exactly one Reversal", async () => {
    let posts = 0;
    server.use(
      http.post(REVERSAL, () => {
        posts += 1;
        return undefined; // real handler
      }),
    );
    const { user, form } = await startReversal(4);
    await user.upload(within(form).getByLabelText("Choose a file"), pdfFile());
    await within(form).findByText(/PDF document/);
    await user.click(within(form).getByRole("button", { name: "Create Reversal" }));
    await user.dblClick(within(form).getByRole("button", { name: "Yes, create Reversal" }));
    await screen.findByText(/Reversal created/);
    expect(posts).toBe(1);
    expect(db.createdCount).toBe(1);
  });

  it("a lost response after the server saved: the list is reloaded for that Farmer and exactly one Reversal exists", async () => {
    db.dropNextResponse = true; // saved, then the connection drops
    const { user, details, form } = await startReversal(4);
    await user.upload(within(form).getByLabelText("Choose a file"), pdfFile());
    await within(form).findByText(/PDF document/);
    await user.click(within(form).getByRole("button", { name: "Create Reversal" }));
    await user.click(within(form).getByRole("button", { name: "Yes, create Reversal" }));

    expect(await screen.findByText("We could not confirm the Reversal. Check the list before trying again.")).toBeInTheDocument();
    await waitFor(() => expect(currentLocation()).toContain(`farmer=${db.disbursements[3].farmerId}`));
    // the reload reveals the Reversal, so the action is gone and nothing can be created twice
    await waitFor(() => expect(within(details).queryByRole("button", { name: "Create Reversal" })).not.toBeInTheDocument());
    expect(db.createdCount).toBe(1);
  });

  it("a lost response before the server saved: the retry reuses the SAME key and creates exactly one Reversal", async () => {
    let attempt = 0;
    const keys: (string | null)[] = [];
    server.use(
      http.post(REVERSAL, ({ request }) => {
        attempt += 1;
        keys.push(request.headers.get("Idempotency-Key"));
        return attempt === 1 ? HttpResponse.error() : undefined;
      }),
    );
    const { user, form } = await startReversal(4);
    await user.upload(within(form).getByLabelText("Choose a file"), pdfFile());
    await within(form).findByText(/PDF document/);
    await user.click(within(form).getByRole("button", { name: "Create Reversal" }));
    await user.click(within(form).getByRole("button", { name: "Yes, create Reversal" }));
    await screen.findByText("We could not confirm the Reversal. Check the list before trying again.");

    await user.click(within(form).getByRole("button", { name: "Create Reversal" }));
    await user.click(within(form).getByRole("button", { name: "Yes, create Reversal" }));
    await screen.findByText(/Reversal created/);
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[0]).toMatch(UUID_V4);
    expect(db.createdCount).toBe(1);
  });

  it("400 'must be flagged first': reloads the record and says so", async () => {
    server.use(http.post(REVERSAL, () => HttpResponse.json({ success: false, error: "x" }, { status: 400 })));
    const { user, form } = await startReversal(4);
    db.disbursements[3].status = "CONFIRMED"; // un-flagged by someone else meanwhile
    await user.upload(within(form).getByLabelText("Choose a file"), pdfFile());
    await within(form).findByText(/PDF document/);
    await user.click(within(form).getByRole("button", { name: "Create Reversal" }));
    await user.click(within(form).getByRole("button", { name: "Yes, create Reversal" }));
    expect(await within(form).findByText("This Disbursement must be flagged before a Reversal can be created.")).toBeInTheDocument();
  });

  it("403 is shown inline", async () => {
    server.use(http.post(REVERSAL, () => HttpResponse.json({ success: false, error: "x" }, { status: 403 })));
    const { user, form } = await startReversal(4);
    await user.upload(within(form).getByLabelText("Choose a file"), pdfFile());
    await within(form).findByText(/PDF document/);
    await user.click(within(form).getByRole("button", { name: "Create Reversal" }));
    await user.click(within(form).getByRole("button", { name: "Yes, create Reversal" }));
    expect(await within(form).findByText(/can create a Reversal/)).toBeInTheDocument();
  });
});

describe("the mock Reversal ignores the Idempotency-Key, like the backend", () => {
  it("REQ-FUNC-DISB.7: second Reversal 409 with any key", async () => {
    await openDisbursements();
    const input = { reason: "Duplicate", justificationFile: pdfFile() };
    await createReversal(disbursementId(5), input, "key-aaaaaaaa-0001");
    expect(db.createdCount).toBe(1);
    for (const key of ["key-aaaaaaaa-0001", "key-bbbbbbbb-0002"]) {
      await expect(
        createReversal(disbursementId(5), { reason: "Duplicate", justificationFile: pdfFile() }, key),
      ).rejects.toMatchObject({ status: 409 });
    }
    expect(db.createdCount).toBe(1);
  });

  it("REQ-FUNC-DISB.7: a Reversal of a record that is not flagged is 400", async () => {
    await openDisbursements();
    await expect(
      createReversal(disbursementId(3), { reason: "Not flagged", justificationFile: pdfFile() }, "key-cccccccc-0003"),
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe("Reversal 409 and the audit history (REQ-FUNC-DISB.7, .10)", () => {
  it("REQ-FUNC-DISB.7: a 409 shows the already-exists notice and removes the action", async () => {
    const { user, details } = await openDetail(4);
    await user.click(within(details).getByRole("button", { name: "Create Reversal" }));
    const form = within(details).getByRole("region", { name: "Create Reversal" });
    // someone else created the Reversal meanwhile
    db.disbursements.push({
      ...db.disbursements[3],
      disbursementId: "eeeeeeee-0000-4000-b000-000000000000",
      status: "CONFIRMED",
      disputeReason: null,
      reversalOfDisbursementId: disbursementId(4),
    });
    await user.upload(within(form).getByLabelText("Choose a file"), pdfFile());
    await within(form).findByText(/PDF document/);
    await user.click(within(form).getByRole("button", { name: "Create Reversal" }));
    await user.click(within(form).getByRole("button", { name: "Yes, create Reversal" }));
    expect(await within(details).findByText("A Reversal already exists for this Disbursement.")).toBeInTheDocument();
    await waitFor(() =>
      expect(within(details).queryByRole("button", { name: "Create Reversal" })).not.toBeInTheDocument(),
    );
  });

  it("REQ-FUNC-DISB.10: the Admin chain lists later Disbursements of the Farmer, with the matching note", async () => {
    db.disbursements.push({
      ...db.disbursements[2],
      disbursementId: "ffffffff-0000-4000-a000-000000000000",
      farmerId: db.disbursements[5].farmerId,
      status: "INITIATED",
      reversalOfDisbursementId: null,
      disputeReason: null,
      createdAt: "2030-01-01T00:00:00.000Z",
    });
    const { details } = await openDetail(6);
    expect(await within(details).findByText(/Later Disbursement ffffffff/)).toBeInTheDocument();
    expect(within(details).getByText(/matched by Farmer and date only/)).toBeInTheDocument();
  });

  it("REQ-FUNC-DISB.6: a zone-less createdAt from the server is read as UTC", async () => {
    const { details } = await openDetail(3);
    // the mock sends createdAt without a zone suffix (see readView); the db copy has the "Z"
    expect(await within(details).findByText(formatTime(db.disbursements[2].createdAt))).toBeInTheDocument();
  });

  it("REQ-FUNC-DISB.10: Staff make no history request and still see Reversed by", async () => {
    const { details } = await openDetail(6, "COLLECTION_CENTER_STAFF");
    await within(details).findByText(/Reversed by/);
    expect(recorder.seen.some((r) => r.url.includes("/history"))).toBe(false);
  });
});
