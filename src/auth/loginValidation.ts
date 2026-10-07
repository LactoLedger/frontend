// Pure login field rules (REQ-NF-USAB-4.2). No React. Mirrors the backend contract (ADR-0004).
export const USERNAME_PATTERN = /^\S{1,50}$/u;
export const PASSWORD_MAX_BYTES = 72;

export function validateUsername(username: string): string | null {
  return USERNAME_PATTERN.test(username)
    ? null
    : "Enter a username of 1 to 50 characters with no spaces.";
}

export function validatePassword(password: string): string | null {
  if (password.trim() === "") return "Enter your password.";
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
    return "Password is too long (72 bytes maximum).";
  }
  return null;
}
