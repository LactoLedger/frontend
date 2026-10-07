import { createContext } from "react";
import type { CollectionCenter } from "../api/types";

export type AuthStatus = "loading" | "authenticated" | "anonymous";

export interface AuthContextValue {
  status: AuthStatus;
  role: string | null;
  center: CollectionCenter | null;
  /** True when the previous session ended by expiry or a 401. */
  expired: boolean;
  /** Non-blocking message when the Collection Center could not be loaded after login. */
  centerNotice: string | null;
  /** Fetches the own Collection Center again; sets centerNotice on failure. Never rejects. */
  refreshCenter(): Promise<void>
  login(username: string, password: string): Promise<void>;
  logout(): Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
