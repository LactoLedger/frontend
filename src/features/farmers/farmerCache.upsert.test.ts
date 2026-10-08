import { describe, expect, it } from "vitest";
import { farmerCache } from "./farmerCache";

const farmer = (n: number, registrationComplete = true) => ({
  farmerId: `id-${n}`,
  mobileNumber: `077000${String(n).padStart(4, "0")}`,
  registrationComplete,
});

describe("farmerCache.upsert (Stage 3 hardening)", () => {
  it("is a no-op when there is no cache yet", async () => {
    await farmerCache.upsert("c-1", farmer(1));
    expect(await farmerCache.getAll()).toEqual([]);
    expect(await farmerCache.getMeta()).toBeNull();
  });

  it("is a no-op for a cache that belongs to another center", async () => {
    await farmerCache.replaceAll("c-1", [farmer(1)]);
    await farmerCache.upsert("c-2", farmer(2));
    expect((await farmerCache.getAll()).map((f) => f.farmerId)).toEqual(["id-1"]);
  });

  it("inserts a new Farmer and keeps refreshedAt unchanged", async () => {
    await farmerCache.replaceAll("c-1", [farmer(1)]);
    const before = await farmerCache.getMeta();
    await farmerCache.upsert("c-1", farmer(2, false));
    expect((await farmerCache.getAll()).map((f) => f.farmerId).sort()).toEqual([
      "id-1",
      "id-2",
    ]);
    expect(await farmerCache.getMeta()).toEqual(before);
  });

  it("updates an existing Farmer (consent recorded)", async () => {
    await farmerCache.replaceAll("c-1", [farmer(1, false)]);
    await farmerCache.upsert("c-1", farmer(1, true));
    expect(await farmerCache.getAll()).toEqual([farmer(1, true)]);
  });

  it("stores only the minimised fields", async () => {
    await farmerCache.replaceAll("c-1", [farmer(1)]);
    await farmerCache.upsert("c-1", { ...farmer(2), phoneType: "SMARTPHONE", extra: "no" } as never);
    const stored = (await farmerCache.getAll()).find((f) => f.farmerId === "id-2");
    expect(Object.keys(stored ?? {}).sort()).toEqual([
      "farmerId",
      "mobileNumber",
      "registrationComplete",
    ]);
  });
});
