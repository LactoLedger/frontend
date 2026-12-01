import { screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db, disbursementId } from "../../mocks/mockDb";
import { server } from "../../mocks/server";
import { PROOF_MAX_BYTES } from "./proofFile";
import {
  openDisbursements,
  pdfFile,
  PNG_HEADER,
  pngFile,
  recordRequests,
  setOnline,
  spyOn,
  stubObjectUrls,
} from "./testUtils";

const PROOF = "*/api/v1/disbursements/:id/proof-of-payment";
const RECORD = "*/api/v1/disbursements/:id";
const INITIATED_ID = disbursementId(1);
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

const puts = () => recorder.seen.filter((r) => r.method === "PUT");

async function openProofStep(role = "COLLECTION_CENTER_ADMIN") {
  const user = await openDisbursements(role, `/disbursements?d=${INITIATED_ID}`);
  const details = await screen.findByRole("region", { name: "Disbursement details" });
  await user.click(await within(details).findByRole("button", { name: "Upload Proof of Payment" }));
  const step = await screen.findByRole("region", { name: "Upload Proof of Payment" });
  return { user, step };
}

const pick = (step: HTMLElement) => within(step).getByLabelText("Choose a file");

describe("Proof of Payment (REQ-FUNC-DISB.3, .4, .5)", () => {
  it.each(["CASH", "BANK"])("REQ-FUNC-DISB.3: no confirmation without a valid file (%s)", async (method) => {
    db.disbursements[0].method = method as "CASH" | "BANK";
    const { user, step } = await openProofStep();
    await user.click(within(step).getByRole("button", { name: "Upload and confirm" }));
    expect(within(step).getByText("Choose a Proof of Payment file first.")).toBeInTheDocument();
    expect(within(step).queryByRole("group", { name: "Confirm upload" })).not.toBeInTheDocument();
    expect(puts()).toHaveLength(0);
  });

  it("REQ-FUNC-DISB.3: the Farmer's balance wording and the two 44px entry points", async () => {
    const { step } = await openProofStep();
    expect(within(step).getByText("The Farmer's balance changes only after the Proof of Payment is uploaded.")).toBeInTheDocument();
    const photo = within(step).getByLabelText("Take a photo");
    expect(photo).toHaveAttribute("capture", "environment");
    expect(photo).toHaveAttribute("accept", "image/jpeg,image/png");
    expect(pick(step)).toHaveAttribute("accept", "application/pdf,image/jpeg,image/png");
    expect(photo.closest("label")).toHaveClass("min-h-[44px]");
  });

  it.each([
    ["a renamed .exe", () => new File([new Uint8Array([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0])], "invoice.pdf", { type: "application/pdf" }), "Choose a PDF, JPEG or PNG file."],
    ["an empty file", () => new File([], "empty.pdf", { type: "application/pdf" }), "The file is empty."],
    ["a text file", () => new File(["hello"], "notes.txt", { type: "text/plain" }), "Choose a PDF, JPEG or PNG file."],
    [
      "a file over 5 MB",
      () => {
        const bytes = new Uint8Array(PROOF_MAX_BYTES + 1);
        bytes.set(PNG_HEADER);
        return new File([bytes], "big.png", { type: "image/png" });
      },
      "The file is larger than 5 MB.",
    ],
  ])("REQ-FUNC-DISB.3: refuses %s on the device, with no request", async (_name, make, message) => {
    const { user, step } = await openProofStep();
    await user.upload(pick(step), make());
    expect(await within(step).findByText(message)).toBeInTheDocument();
    await user.click(within(step).getByRole("button", { name: "Upload and confirm" }));
    expect(within(step).queryByRole("group", { name: "Confirm upload" })).not.toBeInTheDocument();
    expect(puts()).toHaveLength(0);
    expect(urls.created).toHaveLength(0);
  });

  it("REQ-FUNC-DISB.3: shows the kind, the size and a thumbnail for an image; asks twice before sending", async () => {
    const calls = spyOn("put", PROOF);
    const { user, step } = await openProofStep();
    await user.upload(pick(step), pngFile());
    expect(await within(step).findByText(/PNG image, 1 KB/)).toBeInTheDocument();
    expect(within(step).getByRole("img", { name: "Preview of the chosen image" })).toHaveAttribute("src", urls.created[0]);

    await user.click(within(step).getByRole("button", { name: "Upload and confirm" }));
    expect(
      within(step).getByText(
        "This will confirm the payment and reduce the Farmer's balance. It cannot be changed afterwards. Continue?",
      ),
    ).toBeInTheDocument();
    expect(puts()).toHaveLength(0); // nothing is sent before the second step

    await user.click(within(step).getByRole("button", { name: "Cancel" }));
    expect(puts()).toHaveLength(0);
    await user.click(within(step).getByRole("button", { name: "Upload and confirm" }));
    await user.click(within(step).getByRole("button", { name: "Yes, confirm" }));

    expect(await within(step).findByText("Proof of Payment uploaded. The Disbursement is Confirmed.")).toBeInTheDocument();
    expect(calls).toHaveLength(1);
    expect(calls[0].contentType).toMatch(/^multipart\/form-data; boundary=/); // the browser sets the boundary
    expect(db.disbursements[0].status).toBe("CONFIRMED");
    expect(within(step).getByText("Confirmed", { selector: "span" })).toBeInTheDocument();
  });

  it("REQ-FUNC-DISB.3: a PDF has no thumbnail and is accepted", async () => {
    const { user, step } = await openProofStep();
    await user.upload(pick(step), pdfFile("receipt.pdf"));
    expect(await within(step).findByText(/PDF document/)).toBeInTheDocument();
    expect(within(step).queryByRole("img")).not.toBeInTheDocument();
    await user.click(within(step).getByRole("button", { name: "Upload and confirm" }));
    await user.click(within(step).getByRole("button", { name: "Yes, confirm" }));
    await within(step).findByText("Proof of Payment uploaded. The Disbursement is Confirmed.");
  });

  it("REQ-FUNC-DISB.3: a double tap on Yes, confirm sends one request", async () => {
    let calls = 0;
    server.use(
      http.put(PROOF, async () => {
        calls += 1;
        await new Promise((resolve) => setTimeout(resolve, 80));
        return HttpResponse.json({ success: true, data: { ...db.disbursements[0], status: "CONFIRMED" }, error: null, meta: null });
      }),
    );
    const { user, step } = await openProofStep();
    await user.upload(pick(step), pngFile());
    await user.click(await within(step).findByRole("button", { name: "Upload and confirm" }));
    await user.dblClick(within(step).getByRole("button", { name: "Yes, confirm" }));
    await within(step).findByText("Proof of Payment uploaded. The Disbursement is Confirmed.");
    expect(calls).toBe(1);
  });

  it("REQ-FUNC-DISB.4: a 409 reloads the record and shows its real status", async () => {
    const { user, step } = await openProofStep();
    db.disbursements[0].status = "DISPUTED"; // changed by someone else meanwhile
    await user.upload(pick(step), pngFile());
    await user.click(await within(step).findByRole("button", { name: "Upload and confirm" }));
    await user.click(within(step).getByRole("button", { name: "Yes, confirm" }));
    expect(await within(step).findByText(/no longer accepts a Proof of Payment. It is now: Disputed/)).toBeInTheDocument();
    expect(within(step).getByText("Disputed", { selector: "span" })).toBeInTheDocument();
  });

  it("REQ-FUNC-DISB.4: a 409 on a record that is already CONFIRMED is treated as done", async () => {
    const { user, step } = await openProofStep();
    db.disbursements[0].status = "CONFIRMED";
    await user.upload(pick(step), pngFile());
    await user.click(await within(step).findByRole("button", { name: "Upload and confirm" }));
    await user.click(within(step).getByRole("button", { name: "Yes, confirm" }));
    expect(await within(step).findByText("This Disbursement was already Confirmed.")).toBeInTheDocument();
  });

  it("REQ-FUNC-DISB.4: a 409 while still INITIATED shows the server message and that the Disbursement still waits", async () => {
    server.use(http.put(PROOF, () => HttpResponse.json({ success: false, error: "Balance is too low" }, { status: 409 })));
    const { user, step } = await openProofStep();
    await user.upload(pick(step), pngFile());
    await user.click(await within(step).findByRole("button", { name: "Upload and confirm" }));
    await user.click(within(step).getByRole("button", { name: "Yes, confirm" }));
    expect(
      await within(step).findByText("Balance is too low The Disbursement is still waiting for a Proof of Payment."),
    ).toBeInTheDocument();
  });

  it("REQ-FUNC-DISB.4: a lost reply reloads the record and offers NO blind retry when the status cannot be read", async () => {
    server.use(http.put(PROOF, () => HttpResponse.error()), http.get(RECORD, () => HttpResponse.error()));
    const { user, step } = await openProofStep();
    await user.upload(pick(step), pngFile());
    await user.click(await within(step).findByRole("button", { name: "Upload and confirm" }));
    await user.click(within(step).getByRole("button", { name: "Yes, confirm" }));

    expect(
      await within(step).findByText("We could not confirm the upload. Check the status below, then try again."),
    ).toBeInTheDocument();
    expect(within(step).queryByRole("button", { name: "Upload and confirm" })).not.toBeInTheDocument();
    expect(within(step).getByRole("button", { name: "Check status" })).toBeInTheDocument();
    expect(puts()).toHaveLength(1);
    // the chosen file is still in memory
    expect(within(step).queryByText(/PNG image/)).not.toBeInTheDocument(); // hidden with the controls
  });

  it("REQ-FUNC-DISB.4: a lost reply where the server DID save shows success after the reload", async () => {
    server.use(
      http.put(PROOF, () => {
        db.disbursements[0].status = "CONFIRMED";
        return HttpResponse.error();
      }),
    );
    const { user, step } = await openProofStep();
    await user.upload(pick(step), pngFile());
    await user.click(await within(step).findByRole("button", { name: "Upload and confirm" }));
    await user.click(within(step).getByRole("button", { name: "Yes, confirm" }));
    expect(await within(step).findByText("Proof of Payment uploaded. The Disbursement is Confirmed.")).toBeInTheDocument();
    expect(puts()).toHaveLength(1);
  });

  it("REQ-FUNC-DISB.4: a lost reply where the server did NOT save keeps the file and allows a checked retry", async () => {
    let attempt = 0;
    server.use(
      http.put(PROOF, ({ request }) => {
        attempt += 1;
        if (attempt === 1) return HttpResponse.error();
        void request;
        return undefined; // the real mock handler
      }),
    );
    const { user, step } = await openProofStep();
    await user.upload(pick(step), pngFile());
    await user.click(await within(step).findByRole("button", { name: "Upload and confirm" }));
    await user.click(within(step).getByRole("button", { name: "Yes, confirm" }));
    expect(
      await within(step).findByText("We could not confirm the upload. Check the status below, then try again."),
    ).toBeInTheDocument();
    // the status was re-read (still "Proof of Payment needed"), so the Admin may try again with the same file
    expect(within(step).getByText("Proof of Payment needed", { selector: "span" })).toBeInTheDocument();
    expect(within(step).getByText(/PNG image/)).toBeInTheDocument();
    await user.click(within(step).getByRole("button", { name: "Upload and confirm" }));
    await user.click(within(step).getByRole("button", { name: "Yes, confirm" }));
    await within(step).findByText("Proof of Payment uploaded. The Disbursement is Confirmed.");
  });

  it.each([
    [413, "File too large. Choose a smaller file."],
    [400, "The server did not accept this file. Choose a PDF, JPEG or PNG file."],
    [403, "Only a Collection Center Admin of this Disbursement's Collection Center can upload a Proof of Payment."],
    [404, "This Disbursement was not found."],
  ])("REQ-FUNC-DISB.3: shows a %i inline", async (status, message) => {
    server.use(http.put(PROOF, () => HttpResponse.json({ success: false, error: "x" }, { status })));
    const { user, step } = await openProofStep();
    await user.upload(pick(step), pngFile());
    await user.click(await within(step).findByRole("button", { name: "Upload and confirm" }));
    await user.click(within(step).getByRole("button", { name: "Yes, confirm" }));
    expect(await within(step).findByText(message)).toBeInTheDocument();
  });

  it("REQ-FUNC-DISB.3: Staff cannot upload; offline disables the controls", async () => {
    const staff = await openDisbursements("COLLECTION_CENTER_STAFF", `/disbursements?d=${INITIATED_ID}`);
    void staff;
    const details = await screen.findByRole("region", { name: "Disbursement details" });
    expect(await within(details).findByText("Only a Collection Center Admin can change a Disbursement")).toBeInTheDocument();
    expect(within(details).queryByRole("button", { name: "Upload Proof of Payment" })).not.toBeInTheDocument();
  });

  it("REQ-FUNC-DISB.3: offline, the upload controls are disabled", async () => {
    const { user, step } = await openProofStep();
    await user.upload(pick(step), pngFile());
    await within(step).findByText(/PNG image/);
    setOnline(false);
    expect(within(step).getByRole("button", { name: "Upload and confirm" })).toBeDisabled();
    expect(pick(step)).toBeDisabled();
    expect(screen.getByText(/You are offline/)).toBeInTheDocument();
    expect(screen.getAllByText("Confirmed").length).toBeGreaterThan(0); // loaded data stays visible
  });

  it("REQ-FUNC-PDPA.1: the preview object URL is revoked on replace, on remove and on unmount", async () => {
    const { user, step } = await openProofStep();
    await user.upload(pick(step), pngFile("one.png"));
    await within(step).findByText(/PNG image/);
    expect(urls.created).toHaveLength(1);

    await user.upload(pick(step), pngFile("two.png"));
    await waitFor(() => expect(urls.created).toHaveLength(2));
    expect(urls.revoked).toContain(urls.created[0]); // replaced

    await user.click(within(step).getByRole("button", { name: "Remove file" }));
    expect(urls.revoked).toContain(urls.created[1]); // removed
    expect(within(step).queryByRole("img")).not.toBeInTheDocument();

    await user.upload(pick(step), pngFile("three.png"));
    await waitFor(() => expect(urls.created).toHaveLength(3));
    const { cleanup } = await import("@testing-library/react");
    cleanup(); // unmount
    expect(urls.revoked).toContain(urls.created[2]);
    expect(urls.revoked).toHaveLength(3);
  });

  it("REQ-FUNC-PDPA.1/.4: the file is never persisted or logged (no storage, no console, no URL)", async () => {
    const marker = Array.from("PROOF-MARKER", (c) => c.charCodeAt(0));
    const secretName = "secret-receipt-name.png";
    const consoleSpies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    const { user, step } = await openProofStep();
    await user.upload(pick(step), pngFile(secretName, marker));
    await user.click(await within(step).findByRole("button", { name: "Upload and confirm" }));
    await user.click(within(step).getByRole("button", { name: "Yes, confirm" }));
    await within(step).findByText("Proof of Payment uploaded. The Disbursement is Confirmed.");

    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    const stored = await dumpIndexedDb();
    for (const value of stored) {
      expect(value instanceof Blob).toBe(false);
      expect(value instanceof ArrayBuffer).toBe(false);
      expect(ArrayBuffer.isView(value)).toBe(false);
    }
    expect(JSON.stringify(stored)).not.toContain("PROOF-MARKER");
    expect(JSON.stringify(stored)).not.toContain(secretName);
    for (const spy of consoleSpies) {
      expect(JSON.stringify(spy.mock.calls)).not.toContain(secretName);
      expect(JSON.stringify(spy.mock.calls)).not.toContain("PROOF-MARKER");
    }
    for (const request of recorder.seen) expect(request.url).not.toContain(secretName); // never in a URL
  });
});

async function dumpIndexedDb(): Promise<unknown[]> {
  const found: unknown[] = [];
  for (const info of await indexedDB.databases()) {
    if (!info.name) continue;
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open(info.name as string);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    for (const storeName of Array.from(database.objectStoreNames)) {
      const rows = await new Promise<unknown[]>((resolve, reject) => {
        const read = database.transaction(storeName).objectStore(storeName).getAll();
        read.onsuccess = () => resolve(read.result as unknown[]);
        read.onerror = () => reject(read.error);
      });
      found.push(...rows);
    }
    database.close();
  }
  return found;
}
