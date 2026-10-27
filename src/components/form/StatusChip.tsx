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
  neutral: "bg-[#f1f0ec] text-[#57534e]",
};

// Text plus a symbol: the meaning never depends on colour alone.
export default function StatusChip({ tone, children }: { tone: ChipTone; children: ReactNode }) {
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${STYLE[tone]}`}>
      <span aria-hidden="true">{SYMBOL[tone]} </span>
      {children}
    </span>
  );
}
