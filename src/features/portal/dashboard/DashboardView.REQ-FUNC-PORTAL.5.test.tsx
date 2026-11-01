import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../../../mocks/server";
import { renderApp, seedPortalSession } from "../../../test/renderApp";

const DASH = "*/api/v1/portal/dashboard";

describe("Farmer Portal dashboard shows only the Farmer's own known fields (REQ-FUNC-PORTAL.5)", () => {
  it("never renders extra fields and never mentions a balance, rank or comparison", async () => {
    const urls: string[] = [];
    server.use(
      http.get(DASH, ({ request }) => {
        urls.push(request.url);
        return HttpResponse.json({
          success: true,
          error: null,
          meta: null,
          data: {
            ledgerBalance: 98765.43,
            centerAverage: 77777.77,
            rank: "RANK-SENTINEL",
            farmerId: "FARMER-ID-SENTINEL",
            collectionCenterId: "CENTER-ID-SENTINEL",
            volumeTrend: [
              { month: "2026-11", totalVolumeLiters: 10, rank: "RANK-SENTINEL", centerAverage: 55555.55 },
            ],
            qualityTrend: [
              { month: "2026-11", averageFatPercent: 4.2, averageSnfPercent: 8.5, percentile: "PCT-SENTINEL" },
            ],
            earningsTrend: [
              {
                month: "2026-11",
                earnedAmount: 100,
                paidAmount: 50,
                reversedAmount: 0,
                ledgerBalance: 98765.43,
              },
            ],
          },
        });
      }),
    );
    seedPortalSession();
    renderApp("/portal/dashboard");
    await screen.findByRole("figure", { name: "Earned and paid per month" });

    const text = document.body.textContent ?? "";
    for (const hidden of ["98765", "77777", "55555", "SENTINEL"]) expect(text).not.toContain(hidden);
    expect(text).not.toMatch(/balance|rank|average of all/i);
    for (const url of urls) expect(url).not.toMatch(/farmerId|collectionCenterId/i);
    expect(urls).toHaveLength(1);
  });
});
