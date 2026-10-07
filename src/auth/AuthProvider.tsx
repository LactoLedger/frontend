import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { getOwnCollectionCenter } from "../api/centersApi";
import { staffLogin } from "../api/authApi";
import { describeApiError } from "../api/errors";
import { onUnauthorized, setTokenGetter } from "../api/http";
import type { CollectionCenter } from "../api/types";
import { AuthContext } from "./authContext";
import type { AuthContextValue, AuthStatus } from "./authContext";
import { tokenStore } from "./tokenStore";

const MAX_TIMEOUT_MS = 2 ** 31 - 1;

interface SessionState {
  status: AuthStatus;
  role: string | null;
  expiresAt: string | null;
  center: CollectionCenter | null;
  expired: boolean;
  centerNotice: string | null;
}

const INITIAL: SessionState = {
  status: "loading",
  role: null,
  expiresAt: null,
  center: null,
  expired: false,
  centerNotice: null,
};

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>(INITIAL);

  const endSession = useCallback(async (expired: boolean) => {
    setState({ ...INITIAL, status: "anonymous", expired });
    await tokenStore.clearAuth();
  }, []);

  // Restore on startup. No network call: works offline with the cached Collection Center.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { session, center } = await tokenStore.load();
      if (cancelled) return;
      if (!session) {
        setState({ ...INITIAL, status: "anonymous" });
      } else if (Date.parse(session.expiresAt) <= Date.now()) {
        await endSession(true);
      } else {
        setState({
          ...INITIAL,
          status: "authenticated",
          role: session.role,
          expiresAt: session.expiresAt,
          center,
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [endSession]);

  useEffect(() => {
    setTokenGetter(() => tokenStore.peekToken());
    onUnauthorized(() => void endSession(true));
    return () => onUnauthorized(null);
  }, [endSession]);

  // Expire the session at the server-provided expiresAt (REQ-FUNC-AUTH.5, TBD-06).
  const { expiresAt } = state;
  useEffect(() => {
    if (!expiresAt) return;
    const target = Date.parse(expiresAt);
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const remaining = target - Date.now();
      if (remaining <= 0) {
        void endSession(true);
        return;
      }
      timer = setTimeout(schedule, Math.min(remaining, MAX_TIMEOUT_MS));
    };
    schedule();
    return () => clearTimeout(timer);
  }, [expiresAt, endSession]);

  const login = useCallback(async (username: string, password: string) => {
    const data = await staffLogin(username, password);
    await tokenStore.saveSession({
      token: data.token,
      role: data.role,
      expiresAt: data.expiresAt,
    });
    setState({
      ...INITIAL,
      status: "authenticated",
      role: data.role,
      expiresAt: data.expiresAt,
    });
    try {
      const center = await getOwnCollectionCenter();
      await tokenStore.saveCenter(center);
      setState((prev) =>
        prev.status === "authenticated" ? { ...prev, center } : prev,
      );
    } catch (error) {
      const notice = describeApiError(error);
      setState((prev) =>
        prev.status === "authenticated"
          ? { ...prev, centerNotice: notice }
          : prev,
      );
    }
  }, []);

  const logout = useCallback(() => endSession(false), [endSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status: state.status,
      role: state.role,
      center: state.center,
      expired: state.expired,
      centerNotice: state.centerNotice,
      login,
      logout,
    }),
    [state, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
