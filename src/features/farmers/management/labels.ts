import { describeApiError, isApiError } from "../../../api/errors";

// Plain words for the Staff/Admin screens.
export const phoneTypeLabel = (phoneType: string | undefined | null) =>
  phoneType === "FEATURE_PHONE" ? "Basic phone" : phoneType === "SMARTPHONE" ? "Smartphone" : "Unknown";

export const PHONE_TYPE_OPTIONS = [
  { value: "FEATURE_PHONE", label: "Basic phone" },
  { value: "SMARTPHONE", label: "Smartphone" },
];

export const formatTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString() : "";

// Status-driven text for failed writes. Logic never depends on the server's wording.
export function describeWriteError(
  error: unknown,
  notFoundMessage = "This Farmer was not found.",
): string {
  if (!isApiError(error)) return "Something went wrong. Try again.";
  if (error.kind === "network") return "Cannot reach the server. Check your connection and try again.";
  switch (error.status) {
    case 400:
      return "The details were not accepted. Check them and try again.";
    case 403:
      return "You are not allowed to do this.";
    case 404:
      return notFoundMessage;
    default:
      return describeApiError(error);
  }
}
