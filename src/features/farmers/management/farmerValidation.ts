// Pure rules from SRS §4.3.4 (Component 2). The backend stays authoritative.
// Lengths use String.length, which mirrors the Java size checks on the backend.
export const MOBILE_MAX = 20;
export const CONTACT_MAX = 255;

// REQ-FUNC-FARMCC.7: required after trimming. The SRS has NO format rule for the number.
export function validateMobileNumber(text: string): string | null {
  const value = text.trim();
  if (value === "") return "Enter the Farmer's mobile number.";
  if (value.length > MOBILE_MAX) return "The mobile number can have at most 20 characters.";
  return null;
}

export function validatePhoneType(value: string | null): string | null {
  return value === "FEATURE_PHONE" || value === "SMARTPHONE"
    ? null
    : "Choose the phone type.";
}

export function validateContactDetails(text: string): string | null {
  return text.trim().length > CONTACT_MAX
    ? "Contact details can have at most 255 characters."
    : null;
}
