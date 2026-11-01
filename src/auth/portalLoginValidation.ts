// Pure Farmer Portal login field rules (REQ-NF-USAB-4.2). Mirrors the backend only (ADR-0004 F2):
// mobileNumber matches ^\S{1,20}$. No Sri Lankan format is enforced (TBD-27: the backend matches
// the number exactly as stored).
export const MOBILE_NUMBER_MAX_LENGTH = 20;

// Only leading and trailing spaces are removed; the trimmed value is what is sent.
export function normalizeMobileNumber(value: string): string {
  return value.trim();
}

export function validateMobileNumber(value: string): string | null {
  const number = normalizeMobileNumber(value);
  if (number === "") return "Enter your mobile number.";
  if (/\s/u.test(number)) return "Enter the number without spaces.";
  if (number.length > MOBILE_NUMBER_MAX_LENGTH) {
    return "Mobile number is too long (20 characters maximum).";
  }
  return null;
}

export { validatePassword } from "./loginValidation";
