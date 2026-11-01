import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { server } from "../mocks/server";
import { isApiError } from "./errors";
import { onUnauthorized, request, setTokenGetter } from "./http";

const URL_PATH = "*/api/v1/thing";

afterEach(() => {
  onUnauthorized(null);
  setTokenGetter(() => null);
});

async function failure(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected rejection");
}

describe("http client (REQ-FUNC-AUTH.5)", () => {
  it("returns data and meta from the success envelope", async () => {
    const meta = { total: 1, page: 1, limit: 20, totalPages: 1 };
    server.use(
      http.get(URL_PATH, () =>
        HttpResponse.json({ success: true, data: [1], error: null, meta }),
      ),
    );
    await expect(request("/api/v1/thing")).resolves.toEqual({
      data: [1],
      meta,
    });
  });

  it("reads the error string from a four-field error envelope", async () => {
    server.use(
      http.get(URL_PATH, () =>
        HttpResponse.json(
          { success: false, data: null, error: "Bad thing", meta: null },
          { status: 400 },
        ),
      ),
    );
    const error = await failure(request("/api/v1/thing"));
    expect(
      isApiError(error) && error.kind === "http" && error.status === 400,
    ).toBe(true);
    expect(error).toMatchObject({ message: "Bad thing" });
  });

  it("tolerates the legacy two-field error body", async () => {
    server.use(
      http.get(URL_PATH, () =>
        HttpResponse.json({ success: false, error: "Legacy" }, { status: 403 }),
      ),
    );
    expect(await failure(request("/api/v1/thing"))).toMatchObject({
      status: 403,
      message: "Legacy",
    });
  });

  it("turns a non-JSON 500 into a generic http error without throwing a parse error", async () => {
    server.use(
      http.get(
        URL_PATH,
        () => new HttpResponse("<html>boom</html>", { status: 500 }),
      ),
    );
    expect(await failure(request("/api/v1/thing"))).toMatchObject({
      kind: "http",
      status: 500,
    });
  });

  it("reports a rejected fetch as kind network", async () => {
    server.use(http.get(URL_PATH, () => HttpResponse.error()));
    expect(await failure(request("/api/v1/thing"))).toMatchObject({
      kind: "network",
      status: undefined,
    });
  });

  it("attaches the Bearer token when auth is on and omits it when off", async () => {
    const seen: (string | null)[] = [];
    server.use(
      http.get(URL_PATH, ({ request: req }) => {
        seen.push(req.headers.get("Authorization"));
        return HttpResponse.json({
          success: true,
          data: null,
          error: null,
          meta: null,
        });
      }),
    );
    setTokenGetter(() => "abc");
    await request("/api/v1/thing");
    await request("/api/v1/thing", { auth: false });
    expect(seen).toEqual(["Bearer abc", null]);
  });

  it("does not force a JSON content type for FormData", async () => {
    let contentType: string | null = null;
    server.use(
      http.post(URL_PATH, ({ request: req }) => {
        contentType = req.headers.get("Content-Type");
        return HttpResponse.json({
          success: true,
          data: null,
          error: null,
          meta: null,
        });
      }),
    );
    await request("/api/v1/thing", { method: "POST", body: new FormData() });
    expect(contentType).toMatch(/^multipart\/form-data; boundary=/);
  });

  it("fires onUnauthorized once for a 401 on a non-login call", async () => {
    const handler = vi.fn();
    onUnauthorized(handler);
    server.use(
      http.get(URL_PATH, () =>
        HttpResponse.json({ success: false, error: "x" }, { status: 401 }),
      ),
    );
    await failure(request("/api/v1/thing"));
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("does not fire onUnauthorized for a 401 on login (bad credentials)", async () => {
    const handler = vi.fn();
    onUnauthorized(handler);
    server.use(
      http.post(URL_PATH, () =>
        HttpResponse.json({ success: false, error: "x" }, { status: 401 }),
      ),
    );
    await failure(
      request("/api/v1/thing", { method: "POST", body: {}, auth: false }),
    );
    expect(handler).not.toHaveBeenCalled();
  });

  it("calls a per-call onUnauthorized instead of the global one (REQ-FUNC-PORTAL.10)", async () => {
    const global = vi.fn();
    const perCall = vi.fn();
    onUnauthorized(global);
    server.use(
      http.get(URL_PATH, () =>
        HttpResponse.json({ success: false, error: "x" }, { status: 401 }),
      ),
    );
    await failure(request("/api/v1/thing", { onUnauthorized: perCall }));
    expect(perCall).toHaveBeenCalledTimes(1);
    expect(global).not.toHaveBeenCalled();
  });
});
