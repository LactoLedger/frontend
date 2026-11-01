import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { createApiError } from "../api/errors";
import { useApiResource } from "./useApiResource";

interface Deferred {
  signal: AbortSignal;
  resolve: (value: string) => void;
  reject: (error: unknown) => void;
}

function setup() {
  const calls: Deferred[] = [];
  const fetcher = (signal: AbortSignal) =>
    new Promise<string>((resolve, reject) => {
      calls.push({ signal, resolve, reject });
    });
  function Harness() {
    const { data, loading, error, reload } = useApiResource(fetcher);
    return (
      <div>
        <p data-testid="state">
          {loading ? "loading" : "idle"}|{data ?? "-"}|{error ?? "-"}
        </p>
        <button onClick={reload}>reload</button>
      </div>
    );
  }
  const view = render(
    <MemoryRouter initialEntries={["/r"]}>
      <Routes>
        <Route path="/r" element={<Harness />} />
        <Route path="/403" element={<p>forbidden page</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return { calls, view, user: userEvent.setup() };
}

describe("useApiResource (REQ-FUNC-PORTAL.4)", () => {
  it("loads, ignores a stale result after reload and aborts the old request", async () => {
    const { calls, user } = setup();
    await act(async () => calls[0].resolve("first"));
    expect(screen.getByTestId("state")).toHaveTextContent("idle|first|-");
    await user.click(screen.getByText("reload"));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[0].signal.aborted).toBe(true);
    await act(async () => calls[0].resolve("stale"));
    expect(screen.getByTestId("state")).toHaveTextContent("loading|first|-");
    await act(async () => calls[1].resolve("second"));
    expect(screen.getByTestId("state")).toHaveTextContent("idle|second|-");
  });

  it("aborts on unmount", () => {
    const { calls, view } = setup();
    view.unmount();
    expect(calls[0].signal.aborted).toBe(true);
  });

  it("sends an initial-load 403 to /403", async () => {
    const { calls } = setup();
    await act(async () => calls[0].reject(createApiError("http", 403)));
    expect(await screen.findByText("forbidden page")).toBeInTheDocument();
  });

  it("returns other errors as text and keeps the last data", async () => {
    const { calls, user } = setup();
    await act(async () => calls[0].resolve("kept"));
    await user.click(screen.getByText("reload"));
    await waitFor(() => expect(calls).toHaveLength(2));
    await act(async () => calls[1].reject(createApiError("network")));
    expect(screen.getByTestId("state")).toHaveTextContent(/idle\|kept\|Cannot reach the server/);
  });
});
