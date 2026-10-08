import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../mocks/server";
import { createDisbursement, getFarmerBalance, listDisbursements } from "./disbursementsApi";
import type { DisbursementRequest } from "./types";

const ok = (data: unknown, status = 200) =>
  HttpResponse.json({ success: true, data, error: null, meta: null }, { status });

describe("disbursementsApi (REQ-FUNC-DISB.1)", () => {
  it("builds the POST body field by field and sends the Idempotency-Key", async () => {
    let body: unknown;
    let key: string | null = null;
    server.use(
      http.post("*/api/v1/disbursements", async ({ request }) => {
        body = await request.json();
        key = request.headers.get("Idempotency-Key");
        return ok({ disbursementId: "d1", farmerId: "f1", method: "CASH", amount: 5, status: "INITIATED" }, 201);
      }),
    );
    const withExtras = {
      farmerId: "f1",
      method: "CASH",
      amount: 5,
      date: "2026-01-01",
      frequencyContext: "WEEKLY",
      collectionCenterId: "must-not-be-sent",
      extra: "ignored",
    } as DisbursementRequest;
    await createDisbursement(withExtras, "key-1");
    expect(body).toEqual({ farmerId: "f1", method: "CASH", amount: 5, date: "2026-01-01", frequencyContext: "WEEKLY" });
    expect(key).toBe("key-1");
  });

  it("lists with only the given filters and never a center id", async () => {
    const urls: string[] = [];
    server.use(
      http.get("*/api/v1/disbursements", ({ request }) => {
        urls.push(request.url);
        return ok([]);
      }),
    );
    await listDisbursements({ page: 1, limit: 20 });
    await listDisbursements({ page: 2, limit: 50, status: "CONFIRMED", farmerId: "f 1" });
    expect(new URL(urls[0]).search).toBe("?page=1&limit=20");
    expect(new URL(urls[1]).search).toBe("?page=2&limit=50&status=CONFIRMED&farmerId=f+1");
  });

  it("reads the balance exactly as received", async () => {
    server.use(http.get("*/api/v1/farmers/:id/ledger", () => ok({ farmerId: "f1", balance: "0012.500" })));
    expect((await getFarmerBalance("f1")).balance).toBe("0012.500");
  });
});
