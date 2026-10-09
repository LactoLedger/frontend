import { Link } from 'react-router-dom'
import { useAuth } from '../../../auth/useAuth'
import { useIntakeQueue } from './useIntakeQueue'

const plural = (n: number) => (n === 1 ? 'Intake' : 'Intakes')

// Plain words plus a symbol: never colour alone.
export default function QueueBadge() {
  const { waiting, failed, authRequired: runnerAuth } = useIntakeQueue()
  const { limited } = useAuth()
  const authRequired = runnerAuth || limited
  const chips: { symbol: string; text: string; tone: string }[] = []
  if (failed > 0) chips.push({ symbol: '▲', text: `${failed} need attention`, tone: 'bg-error-tint text-error' })
  if (authRequired && waiting > 0) {
    chips.push({ symbol: '●', text: `Sign in to send ${waiting} ${plural(waiting)}`, tone: 'bg-accent-tint text-accent-dark' })
  } else if (waiting > 0) {
    chips.push({ symbol: '…', text: `${waiting} waiting to send`, tone: 'bg-accent-tint text-accent-dark' })
  }
  if (chips.length === 0) chips.push({ symbol: '✓', text: 'All Intakes sent', tone: 'bg-success-tint text-success' })

  return (
    <Link
      to="/intake/new#saved-intakes"
      aria-label={`Saved Intakes: ${chips.map((chip) => chip.text).join(', ')}`}
      className="flex min-h-[44px] flex-wrap items-center gap-1 no-underline"
      data-testid="queue-badge"
    >
      {chips.map((chip) => (
        <span key={chip.text} className={`rounded-full px-3 py-1 text-sm font-medium ${chip.tone}`}>
          <span aria-hidden="true">{chip.symbol} </span>
          {chip.text}
        </span>
      ))}
    </Link>
  )
}
