// Aggregate decimals are shown with two places (SRS 4.3.4, scale 2). The backend sends BigDecimal as a
// JSON number, so 43.50 arrives as 43.5, 0.00 as 0 and 4.00 as 4. TEXT operations only: no rounding,
// no parsing to a number, no arithmetic. Anything unexpected is returned unchanged.
export function toScale2Text(value: number | string | null): string {
  if (value === null) return ''
  const text = String(value)
  if (/^\d+$/.test(text)) return `${text}.00`
  if (/^\d+\.\d$/.test(text)) return `${text}0`
  return text
}
