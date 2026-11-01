import { describe, expect, it } from "vitest";
import { monthLabel, monthShort } from "./monthLabel";

describe("monthLabel (REQ-FUNC-PORTAL.4)", () => {
  it("labels YYYY-MM", () => {
    expect(monthLabel("2026-07")).toBe("Jul 2026");
    expect(monthShort("2026-07")).toBe("Jul");
    expect(monthLabel("2026-01")).toBe("Jan 2026");
    expect(monthShort("2026-12")).toBe("Dec");
  });

  it("returns a malformed value unchanged", () => {
    for (const text of ["", "2026", "2026-13", "2026-00", "x-07", "2026-7"]) {
      expect(monthLabel(text)).toBe(text);
      expect(monthShort(text)).toBe(text);
    }
  });
});
