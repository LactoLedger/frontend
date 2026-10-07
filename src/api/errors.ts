export type ApiErrorKind = "http" | "network" | "parse";

export interface ApiError {
  readonly isApiError: true;
  kind: ApiErrorKind;
  status: number | undefined;
  message: string;
}

function genericForStatus(status: number | undefined): string {
  if (status === undefined) return "Unexpected response from the server.";
  if (status >= 500) return "The server had a problem. Please try again later.";
  if (status === 401) return "Authentication is required.";
  if (status === 403) return "You do not have permission for this action.";
  if (status === 404) return "Not found.";
  return "The request could not be completed.";
}

export function createApiError(
  kind: ApiErrorKind,
  status?: number,
  envelopeError?: string | null,
): ApiError {
  const message =
    typeof envelopeError === "string" && envelopeError.trim() !== ""
      ? envelopeError
      : kind === "network"
        ? "Cannot reach the server. Check your connection."
        : genericForStatus(status);
  return { isApiError: true, kind, status, message };
}

export function isApiError(value: unknown): value is ApiError {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { isApiError?: unknown }).isApiError === true
  );
}

// Short, user-safe text. Logic must use `status`/`kind`, never this text.
export function describeApiError(error: unknown): string {
  if (!isApiError(error)) return "Something went wrong.";
  if (error.kind === "network")
    return "Cannot reach the server. Check your connection.";
  if (error.status !== undefined && error.status >= 500) {
    return "The server had a problem. Please try again later.";
  }
  return error.message;
}
