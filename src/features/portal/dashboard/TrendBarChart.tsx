import type { VolumePoint } from '../../../api/portalTypes'
import { toScale2Text } from '../decimalText'
import { ChartFigure, ChartSvg, Legend, NoData, NumbersTable } from './ChartParts'
import { scaleSeries } from './chartScale'
import { BASELINE_Y, PLOT_HEIGHT, slotLeft, slotWidth } from './chartLayout'
import { monthLabel } from './monthLabel'

// Monthly volume of milk delivered. Bar heights come from chartScale fractions only.
export default function TrendBarChart({ points }: { points: VolumePoint[] }) {
  const count = points.length
  const { fractions, hasData } = scaleSeries(points.map((p) => p.totalVolumeLiters))
  const barWidth = slotWidth(count) * 0.6
  const lastIndex = count - 1
  const last = points[lastIndex]

  return (
    <ChartFigure caption="Volume of milk delivered (litres)">
      {hasData ? (
        <ChartSvg months={points.map((p) => p.month)}>
          {points.map((point, index) => {
            const height = fractions[index] * PLOT_HEIGHT
            const x = slotLeft(index, count) + (slotWidth(count) - barWidth) / 2
            return <rect key={point.month} x={x} y={BASELINE_Y - height} width={barWidth} height={height} className="fill-primary" />
          })}
          {last && (
            <text
              x={slotLeft(lastIndex, count) + (slotWidth(count) + barWidth) / 2}
              y={BASELINE_Y - fractions[lastIndex] * PLOT_HEIGHT - 4}
              textAnchor="end"
              className="fill-secondary text-[11px] font-semibold"
            >
              {toScale2Text(last.totalVolumeLiters)}
            </text>
          )}
        </ChartSvg>
      ) : (
        <NoData />
      )}
      <Legend>
        <li className="flex items-center gap-2">
          <span className="inline-block h-3 w-3 bg-primary" aria-hidden="true" />
          Litres delivered per month
        </li>
      </Legend>
      <NumbersTable>
        <thead>
          <tr>
            <th scope="col" className="py-1 pr-2">Month</th>
            <th scope="col" className="py-1">Litres</th>
          </tr>
        </thead>
        <tbody>
          {points.map((point) => (
            <tr key={point.month} className="border-t border-border">
              <th scope="row" className="py-1 pr-2 font-normal">{monthLabel(point.month)}</th>
              <td className="py-1">{toScale2Text(point.totalVolumeLiters)}</td>
            </tr>
          ))}
        </tbody>
      </NumbersTable>
    </ChartFigure>
  )
}
