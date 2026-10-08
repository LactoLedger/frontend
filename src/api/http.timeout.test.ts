import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_REQUEST_TIMEOUT_MS } from "../config/timeouts";
import { request } from "./http";

// A fetch stand-in that never answers but honours abort, like the real one.
function hangingFetch() {
  return vi.fn(
    (_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        if (init?.signal?.aborted) reject(new DOMException("Aborted", "AbortError"));
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("Aborted", "AbortError")),
        );
      }),
  );
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("request() timeout (Stage 3 hardening)", () => {
  it("maps a timeout to kind network", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", hangingFetch());
    const pending = request("/api/v1/thing", { timeoutMs: 1000 }).catch(
      (error: unknown) => error,
    );
    await vi.advanceTimersByTimeAsync(1000);
    expect(await pending).toMatchObject({ kind: "network", status: undefined });
  });

  it("uses the default timeout constant", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", hangingFetch());
    let settled = false;
    const pending = request("/api/v1/thing").catch((error: unknown) => {
      settled = true;
      return error;
    });
    await vi.advanceTimersByTimeAsync(DEFAULT_REQUEST_TIMEOUT_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toMatchObject({ kind: "network" });
  });

  it("keeps an abort by the caller as an AbortError", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", hangingFetch());
    const controller = new AbortController();
    const pending = request("/api/v1/thing", { signal: controller.signal }).catch(
      (error: unknown) => error,
    );
    controller.abort();
    const error = await pending;
    expect(error).toBeInstanceOf(DOMException);
    expect((error as DOMException).name).toBe("AbortError");
  });

  it("treats an already aborted caller signal as an AbortError", async () => {
    vi.stubGlobal("fetch", hangingFetch());
    const controller = new AbortController();
    controller.abort();
    const error = await request("/api/v1/thing", { signal: controller.signal }).catch(
      (e: unknown) => e,
    );
    expect((error as DOMException).name).toBe("AbortError");
  });

  it("clears the timer when the response is fast", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ success: true, data: 1, error: null, meta: null }), {
            status: 200,
          }),
      ),
    );
    await expect(request("/api/v1/thing", { timeoutMs: 1000 })).resolves.toEqual({
      data: 1,
      meta: null,
    });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("removes its listener from the caller signal when done", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ success: true, data: 1 }), { status: 200 })),
    );
    const controller = new AbortController();
    const remove = vi.spyOn(controller.signal, "removeEventListener");
    await request("/api/v1/thing", { signal: controller.signal });
    expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
  });
});

describe("UPLOAD_TIMEOUT_MS (Stage 5, REQ-FUNC-DISB.3)", () => {
  it("is longer than the default and does not cut a long upload at 30 s", async () => {
    const { UPLOAD_TIMEOUT_MS } = await import("../config/timeouts");
    expect(UPLOAD_TIMEOUT_MS).toBe(120000);
    expect(UPLOAD_TIMEOUT_MS).toBeGreaterThan(DEFAULT_REQUEST_TIMEOUT_MS);
    vi.useFakeTimers();
    vi.stubGlobal("fetch", hangingFetch());
    let settled = false;
    const pending = request("/api/v1/thing", { method: "PUT", timeoutMs: UPLOAD_TIMEOUT_MS }).catch(
      (error: unknown) => {
        settled = true;
        return error;
      },
    );
    await vi.advanceTimersByTimeAsync(DEFAULT_REQUEST_TIMEOUT_MS + 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(UPLOAD_TIMEOUT_MS - DEFAULT_REQUEST_TIMEOUT_MS);
    const error = await pending;
    expect(error).toMatchObject({ kind: "network" });
    const { classifyWriteError } = await import("../features/shared/writeOutcome");
    expect(classifyWriteError(error)).toBe("unknown");
  });
});
