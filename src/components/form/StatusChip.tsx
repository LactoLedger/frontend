import type { ReactNode } from "react";

export type ChipTone = "success" | "warning" | "error" | "neutral";

const SYMBOL: Record<ChipTone, string> = {
  success: "✓",
  warning: "!",
  error: "▲",
  neutral: "•",
};
const STYLE: Record<ChipTone, string> = {
  success: "bg-success-tint text-success",
  warning: "bg-accent-tint text-accent-dark",
  error: "bg-error-tint text-error",
  neutral: "bg-primary-tint text-secondary",
};

// Text plus a symbol: the meaning never depends on colour alone.
export default function StatusChip({ tone, children }: { tone: ChipTone; children: ReactNode }) {
  return (
    <span className={`inline-block rounded-full px-3 py-1 text-sm font-medium ${STYLE[tone]}`}>
      <span aria-hidden="true">{SYMBOL[tone]} </span>
      {children}
    </span>
  );
}
