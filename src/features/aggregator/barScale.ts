// The ONE place on the aggregator dashboard where values become numbers. Geometry only: the output is a
// fraction of the largest value, used for bar widths, and is never rendered as text.
type Raw = number | string | null

const PLAIN_DECIMAL = /^\d+(?:\.\d+)?$/

// null, empty, non-numeric, NaN, infinite and negative values all give "not present".
function toGeometry(v: Raw): number | null {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? v : null
  if (typeof v === 'string' && PLAIN_DECIMAL.test(v)) {
    const parsed = Number(v)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

export interface ScaledBars {
  /** Each in [0, 1], relative to the largest value. Never NaN. */
  fractions: number[]
  present: boolean[]
  hasData: boolean
}

export function scaleBars(values: Raw[]): ScaledBars {
  const parsed = values.map(toGeometry)
  const largest = parsed.reduce<number>((most, v) => Math.max(most, v ?? 0), 0)
  return {
    fractions: parsed.map((v) => (largest > 0 && v !== null ? v / largest : 0)),
    present: parsed.map((v) => v !== null),
    hasData: largest > 0,
  }
}
