import { useEffect } from "react";
import { act, render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { server } from "../mocks/server";
import AggregatorAuthProvider from "./AggregatorAuthProvider";
import { getAggregatorToken, setAggregatorSession } from "./aggregatorSession";
import AuthProvider from "./AuthProvider";
import PortalAuthProvider from "./PortalAuthProvider";
import { clearPortalSession, getPortalToken, setPortalSession } from "./portalSession";
import { tokenStore } from "./tokenStore";
import { useAggregatorAuth } from "./useAggregatorAuth";
import { useAuth } from "./useAuth";

const handles = {} as { agg: ReturnType<typeof useAggregatorAuth>; staff: ReturnType<typeof useAuth> };

function Probe() {
  const agg = useAggregatorAuth();
  const staff = useAuth();
  useEffect(() => {
    handles.agg = agg;
    handles.staff = staff;
  });
  return (
    <p>
      agg:{agg.status} expired:{String(agg.expired)} staff:{staff.status}
    </p>
  );
}

function renderProviders() {
  return render(
    <AuthProvider>
      <PortalAuthProvider>
        <AggregatorAuthProvider>
          <Probe />
        </AggregatorAuthProvider>
      </PortalAuthProvider>
    </AuthProvider>,
  );
}

function mockLogin(role: string, expiresAt = new Date(Date.now() + 60_000).toISOString()) {
  server.use(
    http.post("*/api/v1/auth/aggregator/login", () =>
      HttpResponse.json({
        success: true,
        data: { token: "aggregator-secret", tokenType: "Bearer", expiresAt, role },
        error: null,
        meta: null,
      }),
    ),
  );
}

afterEach(() => vi.useRealTimers());

describe("AggregatorAuthProvider (REQ-FUNC-AUTH.4)", () => {
  it("login success keeps the token in memory only", async () => {
    mockLogin("AGGREGATOR_MANAGEMENT");
    renderProviders();
    await screen.findByText(/agg:anonymous/);
    const saveSession = vi.spyOn(tokenStore, "saveSession");
    await act(() => handles.agg.login("demo-aggregator", "demo-password"));
    expect(screen.getByText(/agg:authenticated/)).toBeInTheDocument();
    expect(handles.agg.role).toBe("AGGREGATOR_MANAGEMENT");
    expect(getAggregatorToken()).toBe("aggregator-secret");
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(saveSession).not.toHaveBeenCalled();
  });

  it("rejects a role other than AGGREGATOR_MANAGEMENT with a generic 401 and keeps nothing", async () => {
    for (const role of ["COLLECTION_CENTER_ADMIN", "FARMER", "", "aggregator_management"]) {
      mockLogin(role);
      renderProviders();
      await screen.findByText(/agg:anonymous/);
      await act(async () => {
        await expect(handles.agg.login("demo-aggregator", "demo-password")).rejects.toMatchObject({ status: 401 });
      });
      expect(getAggregatorToken()).toBeNull();
      expect(screen.getByText(/agg:anonymous/)).toBeInTheDocument();
      document.body.innerHTML = "";
    }
  });

  it("a 401 from the server rejects with a 401 and keeps nothing", async () => {
    renderProviders();
    await screen.findByText(/agg:anonymous/);
    await act(async () => {
      await expect(handles.agg.login("demo-aggregator", "wrong")).rejects.toMatchObject({ status: 401 });
    });
    expect(getAggregatorToken()).toBeNull();
  });

  it("a network error rejects as a network error and keeps nothing", async () => {
    server.use(http.post("*/api/v1/auth/aggregator/login", () => HttpResponse.error()));
    renderProviders();
    await screen.findByText(/agg:anonymous/);
    await act(async () => {
      await expect(handles.agg.login("demo-aggregator", "demo-password")).rejects.toMatchObject({ kind: "network" });
    });
    expect(getAggregatorToken()).toBeNull();
  });

  it("sends exactly { username, password } without an Authorization header", async () => {
    let body: unknown;
    let header: string | null = "unset";
    server.use(
      http.post("*/api/v1/auth/aggregator/login", async ({ request }) => {
        body = await request.json();
        header = request.headers.get("Authorization");
        return HttpResponse.json({ success: false, data: null, error: "x", meta: null }, { status: 401 });
      }),
    );
    renderProviders();
    await screen.findByText(/agg:anonymous/);
    await act(async () => {
      await handles.agg.login("demo-aggregator", "demo-password").catch(() => undefined);
    });
    expect(body).toEqual({ username: "demo-aggregator", password: "demo-password" });
    expect(header).toBeNull();
  });

  it("logout clears the session without the expired flag", async () => {
    mockLogin("AGGREGATOR_MANAGEMENT");
    renderProviders();
    await screen.findByText(/agg:anonymous/);
    await act(() => handles.agg.login("demo-aggregator", "demo-password"));
    act(() => handles.agg.logout());
    expect(getAggregatorToken()).toBeNull();
    expect(screen.getByText(/agg:anonymous expired:false/)).toBeInTheDocument();
  });

  it("ends the session at expiresAt with expired = true", async () => {
    renderProviders();
    await screen.findByText(/agg:anonymous/);
    vi.useFakeTimers();
    act(() => {
      setAggregatorSession({ token: "t", expiresAt: new Date(Date.now() + 5_000).toISOString() });
    });
    expect(screen.getByText(/agg:authenticated/)).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(5_001);
    });
    expect(screen.getByText(/agg:anonymous expired:true/)).toBeInTheDocument();
    expect(getAggregatorToken()).toBeNull();
  });

  it("never touches the Staff tokenStore or the portal session", async () => {
    mockLogin("AGGREGATOR_MANAGEMENT");
    setPortalSession({ token: "portal-token", expiresAt: new Date(Date.now() + 60_000).toISOString() });
    await tokenStore.saveSession({
      token: "mock-token",
      role: "COLLECTION_CENTER_ADMIN",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });
    renderProviders();
    await screen.findByText(/staff:authenticated/);
    const saveSession = vi.spyOn(tokenStore, "saveSession");
    const clearAuth = vi.spyOn(tokenStore, "clearAuth");
    await act(() => handles.agg.login("demo-aggregator", "demo-password"));
    act(() => handles.agg.logout());
    expect(saveSession).not.toHaveBeenCalled();
    expect(clearAuth).not.toHaveBeenCalled();
    expect(getPortalToken()).toBe("portal-token");
    expect(screen.getByText(/staff:authenticated/)).toBeInTheDocument();
    clearPortalSession();
  });

  it("a Staff session or a portal session does not make the aggregator session authenticated", async () => {
    await tokenStore.saveSession({
      token: "mock-token",
      role: "COLLECTION_CENTER_ADMIN",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });
    setPortalSession({ token: "portal-token", expiresAt: new Date(Date.now() + 60_000).toISOString() });
    renderProviders();
    await screen.findByText(/staff:authenticated/);
    expect(screen.getByText(/agg:anonymous/)).toBeInTheDocument();
    expect(handles.agg.role).toBeNull();
    expect(getAggregatorToken()).toBeNull();
    clearPortalSession();
  });
});
