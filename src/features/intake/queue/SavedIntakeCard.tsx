import type { QueuedIntake } from './queueTypes'

const STATUS_LABEL = {
  pending: 'Waiting to send',
  syncing: 'Sending…',
  synced: 'Sent',
  failed: 'Needs attention',
} as const

interface SavedIntakeCardProps {
  record: QueuedIntake
  held: boolean // belongs to another Collection Center and is not sent yet
  onRetry: (idempotencyKey: string) => void
  onDiscard: (record: QueuedIntake) => void
}

function StatusLine({ record, held }: { record: QueuedIntake; held: boolean }) {
  if (held) return <p>Belongs to another Collection Center. Sign in with that account to send it.</p>
  return (
    <p>
      <span className="font-medium">{STATUS_LABEL[record.status]}</span>
      {record.status === 'failed' && record.lastError && <> · {record.lastError.message}</>}
    </p>
  )
}

// Server values are shown exactly as received: no client-side arithmetic on NF, SNF or payout.
function ServerResult({ record }: { record: QueuedIntake }) {
  if (record.status !== 'synced' || !record.result) return null
  return (
    <p className="text-sm">
      Calculated by the server: NF {String(record.result.nf)}, SNF {String(record.result.snf)}, Payout amount{' '}
      {String(record.result.payoutAmount)}
    </p>
  )
}

export default function SavedIntakeCard({ record, held, onRetry, onDiscard }: SavedIntakeCardProps) {
  return (
    <li className="space-y-1 rounded-md border border-border bg-white p-3">
      <p className="font-medium">
        Farmer …{record.farmerLabel} · {record.volumeLiters} L
      </p>
      <p className="text-sm text-secondary">Recorded {new Date(record.recordedAt).toLocaleString()}</p>
      <StatusLine record={record} held={held} />
      <ServerResult record={record} />
      {record.status === 'failed' && !held && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={() => onRetry(record.idempotencyKey)}>
            Try again
          </button>
          <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={() => onDiscard(record)}>
            Discard
          </button>
        </div>
      )}
    </li>
  )
}
