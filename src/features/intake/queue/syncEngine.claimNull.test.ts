import { describe, expect, it, vi } from "vitest";
import { createQueueStore } from "./queueStore";
import { makeRecord, makeSession } from "./queueTestUtils";
import { flushOne } from "./syncEngine";

describe("flushOne when claim returns null (Stage 3 hardening)", () => {
  it("re-reads the record instead of returning the stale snapshot", async () => {
    const queue = createQueueStore({ useBroadcast: false, dbName: "claim-null" });
    const record = makeRecord();
    await queue.enqueue(record);
    // Another sender wins the record and finishes it between our read and our claim.
    const racingQueue = {
      ...queue,
      claim: async (key: string, now: number) => {
        await queue.claim(key, now);
        await queue.markSynced(key, { nf: 1, snf: 2, payoutAmount: 3 });
        return null;
      },
    };
    const send = vi.fn();
    const result = await flushOne(
      { queue: racingQueue, loadSession: async () => makeSession(), send, now: Date.now },
      record.idempotencyKey,
    );
    expect(send).not.toHaveBeenCalled();
    expect(result.state?.status).toBe("synced");
  });
});
