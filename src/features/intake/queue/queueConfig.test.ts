import { describe, expect, it } from "vitest";
import { SEND_TIMEOUT_MS, SYNCING_LEASE_MS } from "./queueConfig";

describe("queue constants (TBD-26)", () => {
  it("a send times out before its lease expires, so a hung send never outlives its claim", () => {
    expect(SEND_TIMEOUT_MS).toBeLessThan(SYNCING_LEASE_MS);
  });
});
