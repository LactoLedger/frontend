// Staff/Admin account rules (SRS §4.3.4, ADR-0006). TBD-23: the 8-character minimum and the
// 72-byte maximum are backend assumptions; only those two are enforced. The backend is authoritative.
import { validateUsername } from "../../auth/loginValidation";

export const PASSWORD_MIN_CHARS = 8;
export const PASSWORD_MAX_BYTES = 72;

// Same rule as login: 1 to 50 non-whitespace characters, counted by code points.
export function validateStaffUsername(username: string): string | null {
  return validateUsername(username);
}

// password.length mirrors Java's size check for the 8-character minimum.
export function validateStaffPassword(password: string): string | null {
  if (password.length < PASSWORD_MIN_CHARS) return "Use at least 8 characters for the password.";
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
    return "The password is too long (72 bytes at most).";
  }
  return null;
}

export function validateStaffRole(role: string | null): string | null {
  return role === "STAFF" || role === "ADMIN" ? null : "Choose a role.";
}
