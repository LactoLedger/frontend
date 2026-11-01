// Timestamps from the backend are Java LocalDateTime values. Spring Boot writes them as ISO text
// WITHOUT a zone ("2026-07-30T06:52:12"); the server clock is UTC, so a zone-less value is UTC.
// Text operations only here: no Date parsing inside toUtcIso. Both the zone-less and the "Z" form work.
const ZONED = /(?:Z|[+-]\d{2}:\d{2})$/
const ZONE_LESS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/

export function toUtcIso(raw: string): string {
  if (ZONED.test(raw)) return raw
  if (ZONE_LESS.test(raw)) return `${raw}Z`
  return raw
}

// Shown in the phone's own time zone. An unreadable value is returned as received.
export function formatPortalTime(raw: string | null | undefined): string {
  if (raw === null || raw === undefined || raw === '') return ''
  const date = new Date(toUtcIso(raw))
  if (Number.isNaN(date.getTime())) return raw
  const day = date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
  const time = date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  return `${day}, ${time}`
}
