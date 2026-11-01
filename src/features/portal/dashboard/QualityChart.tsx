import type { QualityPoint } from '../../../api/portalTypes'
import { toScale2Text } from '../decimalText'
import { ChartFigure, ChartSvg, Legend, NoData, NumbersTable } from './ChartParts'
import { scaleGroup } from './chartScale'
import { BASELINE_Y, PLOT_HEIGHT, slotCenter } from './chartLayout'
import { monthLabel } from './monthLabel'

// Two lines on ONE shared scale (TBD-35: simple monthly averages). A month without an Intake is a gap.
// Fat % uses circles and SNF % uses squares, and the legend is text, so colour is never the only cue.
export default function QualityChart({ points }: { points: QualityPoint[] }) {
  const count = points.length
  const { fractions, present, hasData } = scaleGroup([
    points.map((p) => p.averageFatPercent),
    points.map((p) => p.averageSnfPercent),
  ])
  const lastIndex = count - 1
  const last = points[lastIndex]

  function coords(series: number, index: number): string {
    return `${slotCenter(index, count)},${BASELINE_Y - fractions[series][index] * PLOT_HEIGHT}`
  }

  // Consecutive present months form one line; a missing month breaks it.
  function segments(series: number): number[][] {
    const runs: number[][] = []
    let run: number[] = []
    present[series].forEach((here, index) => {
      if (here) run.push(index)
      else if (run.length > 0) {
        runs.push(run)
        run = []
      }
    })
    if (run.length > 0) runs.push(run)
    return runs
  }

  const SERIES = [
    { index: 0, stroke: 'stroke-accent', fill: 'fill-accent', shape: 'circle' },
    { index: 1, stroke: 'stroke-primary-dark', fill: 'fill-primary-dark', shape: 'square' },
  ] as const

  return (
    <ChartFigure caption="Fat % and SNF % (monthly average)">
      {hasData ? (
        <ChartSvg months={points.map((p) => p.month)}>
          {SERIES.map((s) => (
            <g key={s.index}>
              {segments(s.index).map((run) => (
                <polyline
                  key={run[0]}
                  points={run.map((i) => coords(s.index, i)).join(' ')}
                  fill="none"
                  strokeWidth="2"
                  className={s.stroke}
                />
              ))}
              {points.map((point, i) => {
                if (!present[s.index][i]) return null
                const cx = slotCenter(i, count)
                const cy = BASELINE_Y - fractions[s.index][i] * PLOT_HEIGHT
                return s.shape === 'circle' ? (
                  <circle key={point.month} cx={cx} cy={cy} r="4" className={s.fill} />
                ) : (
                  <rect key={point.month} x={cx - 4} y={cy - 4} width="8" height="8" className={s.fill} />
                )
              })}
              {last && present[s.index][lastIndex] && (
                <text
                  x={slotCenter(lastIndex, count) + 6}
                  y={BASELINE_Y - fractions[s.index][lastIndex] * PLOT_HEIGHT - 8}
                  textAnchor="end"
                  className="fill-secondary text-[11px] font-semibold"
                >
                  {toScale2Text(s.index === 0 ? last.averageFatPercent : last.averageSnfPercent)}
                </text>
              )}
            </g>
          ))}
        </ChartSvg>
      ) : (
        <NoData />
      )}
      <Legend>
        <li className="flex items-center gap-2">
          <svg aria-hidden="true" viewBox="0 0 12 12" className="h-3 w-3">
            <circle cx="6" cy="6" r="5" className="fill-accent" />
          </svg>
          Fat %
        </li>
        <li className="flex items-center gap-2">
          <svg aria-hidden="true" viewBox="0 0 12 12" className="h-3 w-3">
            <rect x="1" y="1" width="10" height="10" className="fill-primary-dark" />
          </svg>
          SNF %
        </li>
      </Legend>
      <NumbersTable>
        <thead>
          <tr>
            <th scope="col" className="py-1 pr-2">Month</th>
            <th scope="col" className="py-1 pr-2">Fat %</th>
            <th scope="col" className="py-1">SNF %</th>
          </tr>
        </thead>
        <tbody>
          {points.map((point) => (
            <tr key={point.month} className="border-t border-border">
              <th scope="row" className="py-1 pr-2 font-normal">{monthLabel(point.month)}</th>
              <td className="py-1 pr-2">{toScale2Text(point.averageFatPercent) || 'No delivery'}</td>
              <td className="py-1">{toScale2Text(point.averageSnfPercent) || 'No delivery'}</td>
            </tr>
          ))}
        </tbody>
      </NumbersTable>
    </ChartFigure>
  )
}
