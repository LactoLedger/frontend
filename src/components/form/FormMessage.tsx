import type { ReactNode } from "react";

interface FormMessageProps {
  tone?: "error" | "success" | "info";
  children: ReactNode | null | undefined;
}

// Form-level message. Errors use role="alert"; success and info use role="status".
export default function FormMessage({ tone = "error", children }: FormMessageProps) {
  if (children === null || children === undefined || children === false || children === "") {
    return null;
  }
  const style =
    tone === "error"
      ? "bg-error-tint text-error"
      : tone === "success"
        ? "bg-success-tint text-success"
        : "bg-primary-tint text-secondary";
  return (
    <p role={tone === "error" ? "alert" : "status"} className={`break-words rounded-md p-3 ${style}`}>
      {children}
    </p>
  );
}
