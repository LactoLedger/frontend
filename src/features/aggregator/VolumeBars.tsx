import type { CenterRow } from './joinCenters'
import Figure from './Figure'
import { scaleBars } from './barScale'

// Bars are decorative (aria-hidden); the Center name and the value are visible text on every row, so
// nothing is conveyed by the bar or its colour alone. Widths come from scaleBars (geometry only).
export default function VolumeBars({ rows }: { rows: CenterRow[] }) {
  const { fractions } = scaleBars(rows.map((row) => row.volume))
  return (
    <section aria-labelledby="volume-bars-heading" className="card space-y-3 p-6">
      <h2 id="volume-bars-heading" className="text-sm font-semibold">
        Volume by Collection Center (aggregate only)
      </h2>
      <ul className="space-y-3">
        {rows.map((row, index) => (
          <li key={row.collectionCenterId}>
            <div className="flex justify-between gap-3 text-sm">
              <span>{row.name}</span>
              <span className="tabular-nums">
                <Figure value={row.volume} /> L
              </span>
            </div>
            <div aria-hidden="true" className="mt-1 h-3 rounded bg-primary-tint">
              <div className="h-3 rounded bg-primary" style={{ width: `${fractions[index] * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
