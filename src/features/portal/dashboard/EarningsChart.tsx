import type { EarningsPoint } from '../../../api/portalTypes'
import { toScale2Text } from '../decimalText'
import { ChartFigure, ChartSvg, Legend, NoData, NumbersTable } from './ChartParts'
import { scaleGroup } from './chartScale'
import { BASELINE_Y, PLOT_HEIGHT, slotLeft, slotWidth } from './chartLayout'
import { monthLabel } from './monthLabel'

const BARS = [
  { name: 'Earned', fill: 'fill-success', swatch: 'bg-success' },
  { name: 'Paid', fill: 'fill-primary', swatch: 'bg-primary' },
  { name: 'Reversed', fill: 'fill-secondary', swatch: 'bg-secondary' },
] as const

// Grouped bars per month on ONE shared scale. No currency symbol (open-contract row 20).
export default function EarningsChart({ points }: { points: EarningsPoint[] }) {
  const count = points.length
  const { fractions, hasData } = scaleGroup([
    points.map((p) => p.earnedAmount),
    points.map((p) => p.paidAmount),
    points.map((p) => p.reversedAmount),
  ])
  const groupWidth = slotWidth(count) * 0.8
  const barWidth = groupWidth / BARS.length
  const last = points[count - 1]

  return (
    <ChartFigure caption="Earned and paid per month">
      {hasData ? (
        <ChartSvg months={points.map((p) => p.month)}>
          {points.map((point, index) =>
            BARS.map((bar, series) => {
              const height = fractions[series][index] * PLOT_HEIGHT
              const x = slotLeft(index, count) + (slotWidth(count) - groupWidth) / 2 + barWidth * series
              return (
                <rect
                  key={`${point.month}-${bar.name}`}
                  x={x}
                  y={BASELINE_Y - height}
                  width={barWidth}
                  height={height}
                  className={bar.fill}
                />
              )
            }),
          )}
        </ChartSvg>
      ) : (
        <NoData />
      )}
      <Legend>
        {BARS.map((bar) => (
          <li key={bar.name} className="flex items-center gap-2">
            <span className={`inline-block h-3 w-3 ${bar.swatch}`} aria-hidden="true" />
            {bar.name}
          </li>
        ))}
      </Legend>
      {last && (
        <p className="mt-1 text-sm">
          {monthLabel(last.month)}: Earned {toScale2Text(last.earnedAmount)}, Paid {toScale2Text(last.paidAmount)},
          Reversed {toScale2Text(last.reversedAmount)}
        </p>
      )}
      <p className="mt-1 text-sm text-secondary">
        Earned: the value of the milk you delivered. Paid: payments recorded for you. Reversed: payments that were
        corrected.
      </p>
      <p className="text-xs text-gray-500">Months are calendar months in UTC.</p>
      <NumbersTable>
        <thead>
          <tr>
            <th scope="col" className="py-1 pr-2">Month</th>
            <th scope="col" className="py-1 pr-2">Earned</th>
            <th scope="col" className="py-1 pr-2">Paid</th>
            <th scope="col" className="py-1">Reversed</th>
          </tr>
        </thead>
        <tbody>
          {points.map((point) => (
            <tr key={point.month} className="border-t border-border">
              <th scope="row" className="py-1 pr-2 font-normal">{monthLabel(point.month)}</th>
              <td className="py-1 pr-2">{toScale2Text(point.earnedAmount)}</td>
              <td className="py-1 pr-2">{toScale2Text(point.paidAmount)}</td>
              <td className="py-1">{toScale2Text(point.reversedAmount)}</td>
            </tr>
          ))}
        </tbody>
      </NumbersTable>
    </ChartFigure>
  )
}
