import { useEffect } from "react";
import { act, render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { server } from "../mocks/server";
import AuthProvider from "./AuthProvider";
import PortalAuthProvider from "./PortalAuthProvider";
import { getPortalToken, setPortalSession } from "./portalSession";
import { tokenStore } from "./tokenStore";
import { usePortalAuth } from "./usePortalAuth";
import { useAuth } from "./useAuth";

// The latest context values, handed to the tests from an effect (not during render).
const handles = {} as { portal: ReturnType<typeof usePortalAuth>; staff: ReturnType<typeof useAuth> };

function Probe() {
  const portalAuth = usePortalAuth();
  const staffAuth = useAuth();
  useEffect(() => {
    handles.portal = portalAuth;
    handles.staff = staffAuth;
  });
  return (
    <p>
      portal:{portalAuth.status} expired:{String(portalAuth.expired)} staff:{staffAuth.status}
    </p>
  );
}

function renderProviders() {
  return render(
    <AuthProvider>
      <PortalAuthProvider>
        <Probe />
      </PortalAuthProvider>
    </AuthProvider>,
  );
}

function mockPortalLogin(role: string, expiresAt = new Date(Date.now() + 60_000).toISOString()) {
  server.use(
    http.post("*/api/v1/auth/portal/login", () =>
      HttpResponse.json({
        success: true,
        data: { token: "portal-secret", tokenType: "Bearer", expiresAt, role },
        error: null,
        meta: null,
      }),
    ),
  );
}

afterEach(() => vi.useRealTimers());

describe("PortalAuthProvider (REQ-FUNC-AUTH.2)", () => {
  it("keeps the token in memory only", async () => {
    mockPortalLogin("FARMER");
    renderProviders();
    await screen.findByText(/portal:anonymous/);
    const saveSession = vi.spyOn(tokenStore, "saveSession");
    const saveCenter = vi.spyOn(tokenStore, "saveCenter");
    await act(() => handles.portal.login("0771000001", "demo-password"));
    expect(screen.getByText(/portal:authenticated/)).toBeInTheDocument();
    expect(getPortalToken()).toBe("portal-secret");
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(saveSession).not.toHaveBeenCalled();
    expect(saveCenter).not.toHaveBeenCalled();
  });

  it("rejects a role other than FARMER and keeps nothing", async () => {
    mockPortalLogin("COLLECTION_CENTER_ADMIN");
    renderProviders();
    await screen.findByText(/portal:anonymous/);
    await act(async () => {
      await expect(handles.portal.login("0771000001", "demo-password")).rejects.toMatchObject({ status: 401 });
    });
    expect(getPortalToken()).toBeNull();
    expect(screen.getByText(/portal:anonymous/)).toBeInTheDocument();
  });

  it("ends the session at expiresAt with expired = true", async () => {
    renderProviders();
    await screen.findByText(/portal:anonymous/);
    vi.useFakeTimers();
    act(() => {
      setPortalSession({ token: "t", expiresAt: new Date(Date.now() + 5_000).toISOString() });
    });
    expect(screen.getByText(/portal:authenticated/)).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(5_001);
    });
    expect(screen.getByText(/portal:anonymous expired:true/)).toBeInTheDocument();
    expect(getPortalToken()).toBeNull();
  });

  it("logout clears the store", async () => {
    mockPortalLogin("FARMER");
    renderProviders();
    await screen.findByText(/portal:anonymous/);
    await act(() => handles.portal.login("0771000001", "demo-password"));
    act(() => handles.portal.logout());
    expect(getPortalToken()).toBeNull();
    expect(screen.getByText(/portal:anonymous expired:false/)).toBeInTheDocument();
  });

  it("a Staff session and a portal session do not affect each other", async () => {
    await tokenStore.saveSession({
      token: "mock-token",
      role: "COLLECTION_CENTER_ADMIN",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });
    renderProviders();
    await screen.findByText(/staff:authenticated/);
    expect(screen.getByText(/portal:anonymous/)).toBeInTheDocument();
    mockPortalLogin("FARMER");
    await act(() => handles.portal.login("0771000001", "demo-password"));
    expect(screen.getByText(/staff:authenticated/)).toBeInTheDocument();
    act(() => handles.portal.logout());
    expect(screen.getByText(/staff:authenticated/)).toBeInTheDocument();
    await act(() => handles.staff.logout());
    expect(screen.getByText(/staff:anonymous/)).toBeInTheDocument();
  });
});
