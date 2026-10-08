import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { createApiError } from "../api/errors";
import type { ApiResult } from "../api/http";
import { usePagedResource } from "./usePagedResource";

type Page = { page: number };
interface Deferred {
  params: Page;
  signal: AbortSignal;
  resolve: (result: ApiResult<string[]>) => void;
  reject: (error: unknown) => void;
}

function setup() {
  const calls: Deferred[] = [];
  const fetcher = (params: Page, signal: AbortSignal) =>
    new Promise<ApiResult<string[]>>((resolve, reject) => {
      calls.push({ params, signal, resolve, reject });
    });

  function Harness() {
    const [page, setPage] = useState(1);
    const { items, meta, loading, error, reload } = usePagedResource(fetcher, { page });
    return (
      <div>
        <p data-testid="state">
          {loading ? "loading" : "idle"}|{items.join(",")}|{meta?.page ?? "-"}|{error ?? "-"}
        </p>
        <button onClick={() => setPage((p) => p + 1)}>next</button>
        <button onClick={reload}>reload</button>
      </div>
    );
  }

  const view = render(
    <MemoryRouter initialEntries={["/list"]}>
      <Routes>
        <Route path="/list" element={<Harness />} />
        <Route path="/403" element={<p>forbidden page</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return { calls, view, user: userEvent.setup() };
}

const ok = (items: string[], page: number): ApiResult<string[]> => ({
  data: items,
  meta: { total: items.length, page, limit: 20, totalPages: 1 },
});

describe("usePagedResource (REQ-NF-PERF-1.4)", () => {
  it("ignores a stale response and aborts the previous request when params change", async () => {
    const { calls, user } = setup();
    expect(calls).toHaveLength(1);
    await user.click(screen.getByText("next"));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[0].signal.aborted).toBe(true);

    await act(async () => {
      calls[1].resolve(ok(["second"], 2));
    });
    await act(async () => {
      calls[0].resolve(ok(["first"], 1)); // arrives late
    });
    expect(screen.getByTestId("state")).toHaveTextContent("idle|second|2|-");
  });

  it("aborts the request on unmount", () => {
    const { calls, view } = setup();
    view.unmount();
    expect(calls[0].signal.aborted).toBe(true);
  });

  it("sends an INITIAL-load 403 to /403", async () => {
    const { calls } = setup();
    await act(async () => {
      calls[0].reject(createApiError("http", 403));
    });
    expect(await screen.findByText("forbidden page")).toBeInTheDocument();
  });

  it("shows a later 403 inline and keeps the last items", async () => {
    const { calls, user } = setup();
    await act(async () => {
      calls[0].resolve(ok(["kept"], 1));
    });
    await user.click(screen.getByText("next"));
    await waitFor(() => expect(calls).toHaveLength(2));
    await act(async () => {
      calls[1].reject(createApiError("http", 403));
    });
    expect(screen.queryByText("forbidden page")).not.toBeInTheDocument();
    expect(screen.getByTestId("state")).toHaveTextContent(/idle\|kept\|1\|.+/);
    expect(screen.getByTestId("state")).not.toHaveTextContent("|-");
  });

  it("shows other errors inline and reload fetches again", async () => {
    const { calls, user } = setup();
    await act(async () => {
      calls[0].reject(createApiError("network"));
    });
    expect(screen.getByTestId("state")).toHaveTextContent("Cannot reach the server");
    await user.click(screen.getByText("reload"));
    await waitFor(() => expect(calls).toHaveLength(2));
    await act(async () => {
      calls[1].resolve(ok(["back"], 1));
    });
    expect(screen.getByTestId("state")).toHaveTextContent("idle|back|1|-");
  });
});
