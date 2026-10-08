import { useIntakeQueue } from './useIntakeQueue'

const plural = (n: number) => (n === 1 ? 'Intake' : 'Intakes')

// Plain words plus a symbol: never colour alone.
export default function QueueBadge() {
  const { waiting, failed, authRequired } = useIntakeQueue()
  const chips: { symbol: string; text: string; tone: string }[] = []
  if (failed > 0) chips.push({ symbol: '▲', text: `${failed} need attention`, tone: 'bg-error-tint text-error' })
  if (authRequired && waiting > 0) {
    chips.push({ symbol: '●', text: `Sign in to send ${waiting} ${plural(waiting)}`, tone: 'bg-accent-tint text-accent' })
  } else if (waiting > 0) {
    chips.push({ symbol: '…', text: `${waiting} waiting to send`, tone: 'bg-accent-tint text-accent' })
  }
  if (chips.length === 0) chips.push({ symbol: '✓', text: 'All Intakes sent', tone: 'bg-success-tint text-success' })

  return (
    <span className="flex flex-wrap gap-1" data-testid="queue-badge">
      {chips.map((chip) => (
        <span key={chip.text} className={`rounded-full px-3 py-1 text-sm font-medium ${chip.tone}`}>
          <span aria-hidden="true">{chip.symbol} </span>
          {chip.text}
        </span>
      ))}
    </span>
  )
}
