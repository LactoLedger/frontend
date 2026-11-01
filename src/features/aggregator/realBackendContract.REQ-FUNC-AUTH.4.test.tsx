import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import type { PayoutData, QualityData, VolumeData } from "../../api/aggregatorTypes";
import { REAL_PAYOUTS_BODY, REAL_QUALITY_BODY, REAL_VOLUME_BODY } from "../../mocks/realBackendFixtures";
import { server } from "../../mocks/server";
import { renderApp, seedAggregatorSession } from "../../test/renderApp";

// REQ-FUNC-AUTH.4: the dashboard against the REAL output of the built backend (not the mocks). JSON.parse
// turns 43.50 into 43.5 and 0.00 into 0, exactly like fetch's response.json().

const serve = (kind: string, body: string) =>
  http.get(`*/api/v1/aggregate/${kind}`, () => HttpResponse.json(JSON.parse(body) as object));

const IDS = {
  alpha: "fcf2e591-541f-4282-98f0-98bd27359f20",
  beta: "86ce576a-0df4-4d86-a0df-6c4ae467c3a5",
  gamma: "c085d7da-86aa-4f6d-bb66-022eb26dd098",
};
const PERIOD = { from: "2019-06-01", to: "2019-06-30" };

// Compile-time check: the parsed bodies have the shapes the types promise (satisfies), and equal them.
const volume = {
  period: PERIOD,
  totalVolumeLiters: 43.5,
  centers: [
    { collectionCenterId: IDS.alpha, name: "Aaa Alpha 2019", region: "North", totalVolumeLiters: 30.5 },
    { collectionCenterId: IDS.beta, name: "Aab Beta 2019", region: "South", totalVolumeLiters: 13 },
    { collectionCenterId: IDS.gamma, name: "Aac Gamma 2019", region: "East", totalVolumeLiters: 0 },
  ],
} satisfies VolumeData;
const quality = {
  period: PERIOD,
  averageFatPercent: 3.9,
  averageSnfPercent: 8.11,
  centers: [
    { collectionCenterId: IDS.alpha, name: "Aaa Alpha 2019", region: "North", averageFatPercent: 4.03, averageSnfPercent: 8.08 },
    { collectionCenterId: IDS.beta, name: "Aab Beta 2019", region: "South", averageFatPercent: 3.78, averageSnfPercent: 8.15 },
    { collectionCenterId: IDS.gamma, name: "Aac Gamma 2019", region: "East", averageFatPercent: null, averageSnfPercent: null },
  ],
} satisfies QualityData;
const payouts = {
  period: PERIOD,
  earnedAmount: 4351.3,
  paidAmount: 850.65,
  reversedAmount: 200,
  centers: [
    { collectionCenterId: IDS.alpha, name: "Aaa Alpha 2019", region: "North", earnedAmount: 3050.55, paidAmount: 800.1, reversedAmount: 200 },
    { collectionCenterId: IDS.beta, name: "Aab Beta 2019", region: "South", earnedAmount: 1300.75, paidAmount: 50.55, reversedAmount: 0 },
    { collectionCenterId: IDS.gamma, name: "Aac Gamma 2019", region: "East", earnedAmount: 0, paidAmount: 0, reversedAmount: 0 },
  ],
} satisfies PayoutData;

async function openReal() {
  server.use(serve("volume", REAL_VOLUME_BODY), serve("quality", REAL_QUALITY_BODY), serve("payouts", REAL_PAYOUTS_BODY));
  seedAggregatorSession();
  renderApp("/aggregator/dashboard");
  await screen.findByRole("table");
}

const card = (label: string) => screen.getByText(label, { selector: "dt" }).closest("div") as HTMLElement;
const rowOf = (name: string) => screen.getByRole("rowheader", { name }).closest("tr") as HTMLElement;
const cells = (name: string) => within(rowOf(name)).getAllByRole("cell").map((cell) => cell.textContent);

describe("real backend contract (REQ-FUNC-AUTH.4)", () => {
  it("the real bodies parse to exactly the typed shapes (JSON numbers lose trailing zeros)", () => {
    expect((JSON.parse(REAL_VOLUME_BODY) as { data: unknown }).data).toEqual(volume);
    expect((JSON.parse(REAL_QUALITY_BODY) as { data: unknown }).data).toEqual(quality);
    expect((JSON.parse(REAL_PAYOUTS_BODY) as { data: unknown }).data).toEqual(payouts);
  });

  it("the KPI cards show the real totals padded to two places", async () => {
    await openReal();
    expect(card("Total volume (litres)")).toHaveTextContent("43.50");
    expect(card("Average Fat% / SNF%")).toHaveTextContent("Fat 3.90");
    expect(card("Average Fat% / SNF%")).toHaveTextContent("SNF 8.11");
    expect(card("Payout earned")).toHaveTextContent("4351.30");
    expect(card("Disbursed")).toHaveTextContent("850.65");
    expect(card("Disbursed")).toHaveTextContent("Reversed: 200.00");
  });

  it("the table shows three rows in the order received, with padded values", async () => {
    await openReal();
    const names = within(screen.getByRole("table"))
      .getAllByRole("rowheader")
      .map((header) => header.textContent);
    expect(names).toEqual(["Aaa Alpha 2019", "Aab Beta 2019", "Aac Gamma 2019"]);
    // Region, Volume, Fat, SNF, earned, disbursed, reversed
    expect(cells("Aaa Alpha 2019")).toEqual(["North", "30.50", "4.03", "8.08", "3050.55", "800.10", "200.00"]);
    expect(cells("Aab Beta 2019")).toEqual(["South", "13.00", "3.78", "8.15", "1300.75", "50.55", "0.00"]);
  });

  it("a Center with no Intakes shows an en dash with the hidden reason and zero amounts", async () => {
    await openReal();
    const gamma = within(rowOf("Aac Gamma 2019")).getAllByRole("cell");
    expect(gamma[1]).toHaveTextContent("0.00");
    for (const cell of [gamma[2], gamma[3]]) {
      expect(cell).toHaveTextContent("–");
      expect(cell).toHaveTextContent("No Intakes in this period");
    }
    expect(gamma.slice(4).map((cell) => cell.textContent)).toEqual(["0.00", "0.00", "0.00"]);
  });

  it("shows the period from the response, the caption, and no collectionCenterId anywhere", async () => {
    await openReal();
    expect(screen.getByText("1 Jun 2019 to 30 Jun 2019 (UTC days)")).toBeInTheDocument();
    expect(within(screen.getByRole("table")).getByText("3 Collection Centers")).toBeInTheDocument();
    const html = document.body.innerHTML;
    for (const id of Object.values(IDS)) expect(html).not.toContain(id);
    expect(html).not.toMatch(/collectionCenterId/i);
  });
});
