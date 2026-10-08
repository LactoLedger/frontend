// Display helpers. Amounts and balances are shown exactly as received: no rounding, no currency
// symbol (the SRS names no currency for Disbursements).
import type { Disbursement } from "../../api/types";

export const shortId = (id: string) => id.slice(0, 8);

export function methodLabel(method: string): string {
  return method === "BANK" ? "Bank" : method === "CASH" ? "Cash" : method;
}

export function frequencyLabel(value: string | undefined): string {
  return value === "WEEKLY" ? "Weekly" : value === "MONTHLY" ? "Monthly" : (value ?? "Not recorded");
}

export const amountText = (record: Pick<Disbursement, "amount">) => String(record.amount);

export const FARMER_NOT_SAVED = "not in the saved list";
