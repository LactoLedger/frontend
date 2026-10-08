import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createApiError } from "../../api/errors";
import { classifyWriteError } from "./writeOutcome";

describe("classifyWriteError (unknown-outcome protocol)", () => {
  it("is total: every status 100 to 599 plus network gives exactly one known class", () => {
    const classes = new Set(["rejected", "unauthorized", "unknown"]);
    fc.assert(
      fc.property(fc.integer({ min: 100, max: 599 }), (status) => {
        const result = classifyWriteError(createApiError("http", status));
        expect(classes.has(result)).toBe(true);
        if (status === 401) expect(result).toBe("unauthorized");
        else if (status >= 400 && status < 500) expect(result).toBe("rejected");
        else expect(result).toBe("unknown");
      }),
      { numRuns: 500 },
    );
    expect(classes.has(classifyWriteError(createApiError("network")))).toBe(true);
  });

  it("covers every status once, no gaps", () => {
    const seen = new Map<string, number>();
    for (let status = 100; status <= 599; status += 1) {
      const result = classifyWriteError(createApiError("http", status));
      seen.set(result, (seen.get(result) ?? 0) + 1);
    }
    expect([...seen.values()].reduce((a, b) => a + b, 0)).toBe(500);
    expect(seen.get("unauthorized")).toBe(1);
    expect(seen.get("rejected")).toBe(99); // 400..499 except 401
  });

  it("treats network errors, parse errors on a 2xx, aborts and foreign errors as unknown", () => {
    expect(classifyWriteError(createApiError("network"))).toBe("unknown");
    expect(classifyWriteError(createApiError("parse", 200))).toBe("unknown");
    expect(classifyWriteError(new DOMException("Aborted", "AbortError"))).toBe("unknown");
    expect(classifyWriteError(new Error("boom"))).toBe("unknown");
    expect(classifyWriteError(undefined)).toBe("unknown");
  });
});
