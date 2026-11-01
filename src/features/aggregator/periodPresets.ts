// Period presets (UTC calendar days). "This month" sends NO from/to: the backend default is the current
// UTC month. Only UTC functions are used, never local time. The range is far below the 366-day cap.
export type PeriodId = 'this-month' | 'last-month' | 'last-3-months'

export interface PeriodRange {
  from?: string
  to?: string
}

export const PERIOD_OPTIONS: { value: PeriodId; label: string }[] = [
  { value: 'this-month', label: 'This month' },
  { value: 'last-month', label: 'Last month' },
  { value: 'last-3-months', label: 'Last 3 months (including this month)' },
]

const two = (n: number) => String(n).padStart(2, '0')

function dayText(time: number): string {
  const d = new Date(time)
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`
}

// Date.UTC rolls months over (month -1 is December of the previous year; day 0 is the day before).
function monthsRange(year: number, firstMonth: number, lastMonth: number): PeriodRange {
  return { from: dayText(Date.UTC(year, firstMonth, 1)), to: dayText(Date.UTC(year, lastMonth + 1, 0)) }
}

export function periodRange(id: PeriodId, now: Date = new Date()): PeriodRange {
  const year = now.getUTCFullYear()
  const month = now.getUTCMonth()
  if (id === 'last-month') return monthsRange(year, month - 1, month - 1)
  if (id === 'last-3-months') return monthsRange(year, month - 2, month)
  return {}
}

const MONTH_NAMES: Record<string, string> = {
  '01': 'Jan', '02': 'Feb', '03': 'Mar', '04': 'Apr', '05': 'May', '06': 'Jun',
  '07': 'Jul', '08': 'Aug', '09': 'Sep', '10': 'Oct', '11': 'Nov', '12': 'Dec',
}

// "2026-11-01" -> "1 Nov 2026" by string splitting (no Intl, no locale). Unexpected text is unchanged.
function dayLabel(text: string): string {
  const [year, month, day] = text.split('-')
  const name = MONTH_NAMES[month]
  return name === undefined || day === undefined ? text : `${day.replace(/^0/, '')} ${name} ${year}`
}

export function periodText(period: { from: string; to: string }): string {
  return `${dayLabel(period.from)} to ${dayLabel(period.to)} (UTC days)`
}
