import { useId } from 'react'
import type { ReactNode } from 'react'
import { BASELINE_Y, PLOT_LEFT, PLOT_WIDTH, VIEW_HEIGHT, VIEW_WIDTH, LABEL_Y, slotCenter } from './chartLayout'
import { monthShort } from './monthLabel'

// Decorative drawing: the numbers are in the table and the labels, so the SVG is hidden from
// assistive technology.
export function ChartSvg({ children, months }: { children: ReactNode; months: string[] }) {
  return (
    <svg viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`} aria-hidden="true" focusable="false" className="w-full">
      <line
        x1={PLOT_LEFT}
        x2={PLOT_LEFT + PLOT_WIDTH}
        y1={BASELINE_Y}
        y2={BASELINE_Y}
        className="stroke-border"
        strokeWidth="1"
      />
      {children}
      {months.map((month, index) => (
        <text
          key={month}
          x={slotCenter(index, months.length)}
          y={LABEL_Y}
          textAnchor="middle"
          className="fill-secondary text-[11px]"
        >
          {monthShort(month)}
        </text>
      ))}
    </svg>
  )
}

export function Legend({ children }: { children: ReactNode }) {
  return <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-secondary">{children}</ul>
}

export function NoData() {
  return <p className="rounded-md bg-primary-tint p-3 text-sm text-secondary">Nothing to show for this period.</p>
}

// Collapsed by default; the summary is at least 44 px tall.
export function NumbersTable({ children }: { children: ReactNode }) {
  return (
    <details className="mt-2">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-primary-dark">
        Show the numbers
      </summary>
      <table className="w-full text-left text-sm">{children}</table>
    </details>
  )
}

// <figure> named by its <figcaption> (aria-labelledby, so every assistive technology gets the name).
export function ChartFigure({ caption, children }: { caption: string; children: ReactNode }) {
  const id = useId()
  return (
    <figure aria-labelledby={id} className="card p-4">
      <figcaption id={id} className="mb-2 font-semibold">
        {caption}
      </figcaption>
      {children}
    </figure>
  )
}
