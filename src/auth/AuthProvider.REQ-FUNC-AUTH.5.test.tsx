import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { openDB } from "idb";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import { server } from "../mocks/server";
import { seedSession } from "../test/renderApp";
import AuthProvider from "./AuthProvider";
import { tokenStore } from "./tokenStore";
import { useAuth } from "./useAuth";

function Probe() {
  const { status, role, center, expired, centerNotice, login, logout } =
    useAuth();
  return (
    <div>
      <p>status:{status}</p>
      <p>role:{role ?? "none"}</p>
      <p>center:{center?.name ?? "none"}</p>
      <p>expired:{String(expired)}</p>
      <p>notice:{centerNotice ?? "none"}</p>
      <button
        onClick={() =>
          void login("demo-admin", "demo-password").catch(() => {})
        }
      >
        login
      </button>
      <button onClick={() => void logout()}>logout</button>
    </div>
  );
}

const mount = () =>
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );

describe("AuthProvider (REQ-FUNC-AUTH.5, REQ-FUNC-AUTH.1)", () => {
  it("persists a login and restores it after a simulated reload", async () => {
    const user = userEvent.setup();
    const first = mount();
    await screen.findByText("status:anonymous");
    await user.click(screen.getByText("login"));
    await screen.findByText("center:Demo Collection Center");
    first.unmount();

    mount();
    await screen.findByText("status:authenticated");
    expect(
      screen.getByText("role:COLLECTION_CENTER_ADMIN"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("center:Demo Collection Center"),
    ).toBeInTheDocument();
  });

  it("treats an expired stored session as anonymous with expired=true", async () => {
    await seedSession("COLLECTION_CENTER_STAFF", -1000);
    mount();
    await screen.findByText("status:anonymous");
    expect(screen.getByText("expired:true")).toBeInTheDocument();
    expect((await tokenStore.load()).session).toBeNull();
  });

  it("logout clears the session and center but not an unrelated IndexedDB store", async () => {
    const other = await openDB("lactoledger-intake-test", 1, {
      upgrade(db) {
        db.createObjectStore("queue");
      },
    });
    await other.put("queue", { liters: 1 }, "a");
    await seedSession();
    const user = userEvent.setup();
    mount();
    await screen.findByText("status:authenticated");
    await user.click(screen.getByText("logout"));
    await screen.findByText("status:anonymous");

    const stored = await tokenStore.load();
    expect(stored).toEqual({ session: null, center: null });
    expect(screen.getByText("expired:false")).toBeInTheDocument();
    expect(await other.get("queue", "a")).toEqual({ liters: 1 });
    other.close();
  });

  it("restores an unexpired session offline without any network call", async () => {
    await seedSession();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    mount();
    await screen.findByText("status:authenticated");
    expect(
      screen.getByText("center:Demo Collection Center"),
    ).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("keeps the session and shows a notice when the Collection Center call fails", async () => {
    server.use(
      http.get("*/api/v1/collection-centers", () => HttpResponse.error()),
    );
    const user = userEvent.setup();
    mount();
    await screen.findByText("status:anonymous");
    await user.click(screen.getByText("login"));
    await waitFor(() =>
      expect(screen.getByText(/notice:Cannot reach/)).toBeInTheDocument(),
    );
    expect(screen.getByText("status:authenticated")).toBeInTheDocument();
    expect(screen.getByText("center:none")).toBeInTheDocument();
  });

  it("ends the session with expired=true when a protected call returns 401 (REQ-FUNC-AUTH.5)", async () => {
    server.use(
      http.get("*/api/v1/collection-centers", () =>
        HttpResponse.json(
          { success: false, error: "Invalid or expired authentication token" },
          { status: 401 },
        ),
      ),
    );
    const user = userEvent.setup();
    mount();
    await screen.findByText("status:anonymous");
    await user.click(screen.getByText("login"));
    await screen.findByText("expired:true");
    expect(screen.getByText("status:anonymous")).toBeInTheDocument();
  });

  it("expires the session at expiresAt", async () => {
    await seedSession("COLLECTION_CENTER_STAFF", 150);
    mount();
    await screen.findByText("status:authenticated");
    await screen.findByText("status:anonymous");
    expect(screen.getByText("expired:true")).toBeInTheDocument();
  });
});
