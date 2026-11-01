// "YYYY-MM" to a label by string splitting only. Never Date or Intl: a timezone shift would move the
// month. TBD-35 (OPEN): the backend buckets months in UTC. A malformed value is returned unchanged.
const MONTHS: Record<string, string> = {
  '01': 'Jan',
  '02': 'Feb',
  '03': 'Mar',
  '04': 'Apr',
  '05': 'May',
  '06': 'Jun',
  '07': 'Jul',
  '08': 'Aug',
  '09': 'Sep',
  '10': 'Oct',
  '11': 'Nov',
  '12': 'Dec',
}

function parts(month: string): { year: string; name: string } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(month)
  if (!match) return null
  const name = MONTHS[match[2]] as string | undefined
  return name === undefined ? null : { year: match[1], name }
}

export function monthLabel(month: string): string {
  const found = parts(month)
  return found ? `${found.name} ${found.year}` : month
}

export function monthShort(month: string): string {
  return parts(month)?.name ?? month
}
