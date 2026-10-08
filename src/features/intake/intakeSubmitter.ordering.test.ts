import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApiError } from "../../api/errors";
import { requestBackgroundSync } from "./queue/backgroundSync";
import { createQueueStore } from "./queue/queueStore";
import { makeSession } from "./queue/queueTestUtils";
import type { SyncDeps } from "./queue/syncEngine";
import { saveIntake } from "./intakeSubmitter";
import type { IntakeFormValues } from "./intakeValidation";

vi.mock("./queue/backgroundSync", () => ({
  requestBackgroundSync: vi.fn(() => Promise.resolve()),
}));

const CENTER = { collectionCenterId: "mock-center-1", name: "Demo", region: "Central" };
const VALUES: IntakeFormValues = {
  farmer: { farmerId: "00000000-0000-4000-8000-000000000042", mobileNumber: "0771234007" },
  volume: "20",
  lr: "28",
  fat: "4.5",
};
let dbCounter = 0;
const events: string[] = [];

function deps(send: SyncDeps["send"]): SyncDeps {
  const queue = createQueueStore({
    useBroadcast: false,
    dbName: `ordering-${(dbCounter += 1)}`,
  });
  return { queue, loadSession: async () => makeSession(), send, now: Date.now };
}

const setOnline = (value: boolean) =>
  Object.defineProperty(navigator, "onLine", { configurable: true, value });

beforeEach(() => {
  events.length = 0;
  vi.mocked(requestBackgroundSync).mockImplementation(() => {
    events.push("sync-registered");
    return Promise.resolve();
  });
});
afterEach(() => setOnline(true));

describe("saveIntake registers Background Sync in the right order (Stage 3 hardening)", () => {
  it("online and created: never registers", async () => {
    const d = deps(async () => {
      events.push("send");
      return { record: { nf: 0, snf: 0, payoutAmount: 0 } };
    });
    await saveIntake(VALUES, CENTER, d);
    expect(events).toEqual(["send"]);
  });

  it("online and left pending: registers only AFTER the immediate attempt", async () => {
    const d = deps(async () => {
      events.push("send");
      throw createApiError("network");
    });
    const outcome = await saveIntake(VALUES, CENTER, d);
    expect(outcome).toEqual({ status: "queued", reason: "retry" });
    expect(events).toEqual(["send", "sync-registered"]);
  });

  it("offline: registers right after the write-ahead and sends nothing", async () => {
    setOnline(false);
    const send = vi.fn();
    const d = deps(send);
    const outcome = await saveIntake(VALUES, CENTER, d);
    expect(outcome).toEqual({ status: "queued", reason: "offline" });
    expect(events).toEqual(["sync-registered"]);
    expect(send).not.toHaveBeenCalled();
    expect(await d.queue.list()).toHaveLength(1);
  });
});
