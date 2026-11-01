// The ONE place on the dashboard where values become numbers. Geometry only: the output is a fraction
// of the largest value, used for bar heights and point positions, and is never rendered as text.
// TBD-35 (OPEN): the averages and month buckets come from the backend; nothing is recomputed here.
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

export interface ScaledSeries {
  /** Each in [0, 1], relative to the largest value on the scale. Never NaN. */
  fractions: number[]
  /** Whether the value was a usable number (a gap in a line chart when false). */
  present: boolean[]
  hasData: boolean
}

export interface ScaledGroup {
  fractions: number[][]
  present: boolean[][]
  hasData: boolean
}

export function scaleGroup(series: Raw[][]): ScaledGroup {
  const parsed = series.map((values) => values.map(toGeometry))
  const largest = parsed.reduce(
    (outer, values) => values.reduce<number>((inner, v) => Math.max(inner, v ?? 0), outer),
    0,
  )
  return {
    fractions: parsed.map((values) => values.map((v) => (largest > 0 && v !== null ? v / largest : 0))),
    present: parsed.map((values) => values.map((v) => v !== null)),
    hasData: largest > 0,
  }
}

export function scaleSeries(values: Raw[]): ScaledSeries {
  const { fractions, present, hasData } = scaleGroup([values])
  return { fractions: fractions[0], present: present[0], hasData }
}
