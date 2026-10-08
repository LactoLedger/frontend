// Shared helpers for the Disbursement UI tests (never imported by app code).
import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { vi } from "vitest";
import { MOCK_FARMERS } from "../../mocks/handlers";
import { server } from "../../mocks/server";
import { renderApp, seedSession } from "../../test/renderApp";
import { farmerCache } from "../farmers/farmerCache";

export const PNG_HEADER = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
export const PDF_HEADER = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31];

export const pngFile = (name = "proof.png", extra: number[] = [1, 2, 3, 4]) =>
  new File([new Uint8Array([...PNG_HEADER, ...extra])], name, { type: "image/png" });
export const pdfFile = (name = "justification.pdf") =>
  new File([new Uint8Array([...PDF_HEADER, 1, 2, 3])], name, { type: "application/pdf" });

export function setOnline(value: boolean) {
  Object.defineProperty(navigator, "onLine", { configurable: true, value });
  act(() => {
    window.dispatchEvent(new Event(value ? "online" : "offline"));
  });
}

export interface SeenRequest {
  method: string;
  url: string;
  key: string | null;
}

// Records every request (method, URL, Idempotency-Key). Call stop() in afterEach.
export function recordRequests() {
  const seen: SeenRequest[] = [];
  const listener = ({ request }: { request: Request }) => {
    seen.push({ method: request.method, url: request.url, key: request.headers.get("Idempotency-Key") });
  };
  server.events.on("request:start", listener);
  return { seen, stop: () => server.events.removeListener("request:start", listener) };
}

export interface Captured {
  contentType: string;
  json: unknown;
  key: string | null;
}

// A spy handler: records the call and falls through to the real mock handler (returns nothing).
export function spyOn(method: "post" | "put", path: string): Captured[] {
  const calls: Captured[] = [];
  server.use(
    http[method](path, async ({ request }) => {
      const clone = request.clone();
      const contentType = clone.headers.get("content-type") ?? "";
      calls.push({
        contentType,
        json: contentType.includes("json") ? await clone.json().catch(() => null) : null,
        key: request.headers.get("Idempotency-Key"),
      });
    }),
  );
  return calls;
}

export async function openDisbursements(
  role = "COLLECTION_CENTER_ADMIN",
  path = "/disbursements",
  options: { cacheFarmers?: boolean } = {},
) {
  await seedSession(role);
  if (options.cacheFarmers !== false) await farmerCache.replaceAll("mock-center-1", MOCK_FARMERS);
  renderApp(path);
  // applyAccept false: lets a test pick a file the `accept` filter would hide, like a real user can.
  return userEvent.setup({ applyAccept: false });
}

export const FARMER_NO_BANK = MOCK_FARMERS[0];
export const FARMER_OTHER = MOCK_FARMERS[2];

export async function chooseFarmer(
  user: ReturnType<typeof userEvent.setup>,
  form: HTMLElement,
  mobile: string,
) {
  await user.type(within(form).getByRole("combobox"), mobile);
  await user.click(await within(form).findByRole("option", { name: new RegExp(mobile) }));
}

export const formRegion = () => screen.getByRole("form", { name: "New Disbursement" });

// URL.createObjectURL does not exist in jsdom: stub it and record what is created and revoked.
export function stubObjectUrls() {
  const created: string[] = [];
  const revoked: string[] = [];
  let counter = 0;
  URL.createObjectURL = vi.fn(() => {
    counter += 1;
    const url = `blob:test/${counter}`;
    created.push(url);
    return url;
  });
  URL.revokeObjectURL = vi.fn((url: string) => {
    revoked.push(url);
  });
  return {
    created,
    revoked,
    restore: () => {
      Reflect.deleteProperty(URL, "createObjectURL");
      Reflect.deleteProperty(URL, "revokeObjectURL");
    },
  };
}

export const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
