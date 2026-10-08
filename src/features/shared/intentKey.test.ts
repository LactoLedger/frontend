import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { IntentKey } from "./intentKey";

function counter() {
  let n = 0;
  return () => `key-${++n}`;
}

describe("IntentKey: one key per intent (Idempotency-Key rule)", () => {
  it("is generated on the first attempt and REUSED for an identical retry", () => {
    const intent = new IntentKey(counter());
    const first = intent.acquire("same values");
    expect(intent.acquire("same values")).toBe(first);
    expect(intent.acquire("same values")).toBe(first);
  });

  it("is regenerated when any value changes", () => {
    const intent = new IntentKey(counter());
    const first = intent.acquire("a");
    const second = intent.acquire("b");
    expect(second).not.toBe(first);
    expect(intent.acquire("b")).toBe(second);
  });

  it("is regenerated after a definitive result (release)", () => {
    const intent = new IntentKey(counter());
    const first = intent.acquire("a");
    intent.release();
    expect(intent.acquire("a")).not.toBe(first);
  });

  it("property: the same fingerprint always gives the same key until released", () => {
    fc.assert(
      fc.property(fc.array(fc.string(), { minLength: 1, maxLength: 12 }), (fingerprints) => {
        const intent = new IntentKey(counter());
        const seen = new Map<string, string>();
        let previous: string | null = null;
        for (const fingerprint of fingerprints) {
          const key = intent.acquire(fingerprint);
          if (fingerprint === previous) expect(key).toBe(seen.get(fingerprint));
          seen.set(fingerprint, key);
          previous = fingerprint;
        }
      }),
    );
  });
});
