import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../../auth/useAuth'
import { isStoragePersisted } from './queueStore'
import type { QueuedIntake } from './queueTypes'
import { useIntakeQueue } from './useIntakeQueue'

const STATUS_LABEL = {
  pending: 'Waiting to send',
  syncing: 'Sending…',
  synced: 'Sent',
  failed: 'Needs attention',
} as const

// Below the form on /intake/new. Discard is the ONLY deletion path and needs confirmation.
export default function SavedIntakesPanel() {
  const { center } = useAuth()
  const { records, waiting, flushing, syncNow, retry, discard } = useIntakeQueue()
  const [persisted, setPersisted] = useState(true)
  const centerId = center?.collectionCenterId ?? null
  const { hash } = useLocation()
  const sectionRef = useRef<HTMLElement | null>(null)

  // The header badge links here: scroll to the panel and move focus into it.
  useEffect(() => {
    if (hash !== '#saved-intakes') return
    sectionRef.current?.scrollIntoView?.()
    sectionRef.current?.focus()
  }, [hash])

  useEffect(() => {
    let cancelled = false
    void isStoragePersisted().then((value) => {
      if (!cancelled) setPersisted(value)
    })
    return () => {
      cancelled = true
    }
  }, [waiting])

  function confirmDiscard(record: QueuedIntake) {
    const ok = window.confirm(
      'Discard this Intake? It will NOT be recorded. This cannot be undone.',
    )
    if (ok) void discard(record.idempotencyKey)
  }

  const rows = [...records].reverse()

  return (
    <section
      id="saved-intakes"
      ref={sectionRef}
      tabIndex={-1}
      aria-labelledby="saved-intakes-heading"
      className="space-y-3"
    >
      <h2 id="saved-intakes-heading" className="text-xl font-bold text-primary">
        Saved Intakes
      </h2>
      {waiting > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={() => void syncNow()} disabled={flushing}>
            {flushing ? 'Sending…' : 'Retry sync'}
          </button>
          {!persisted && (
            <p className="text-sm text-secondary">
              This browser may delete saved Intakes if storage runs low.
            </p>
          )}
        </div>
      )}
      {rows.length === 0 ? (
        <p className="text-secondary">No saved Intakes yet.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((record) => {
            const held = centerId !== null && record.collectionCenterId !== centerId && record.status !== 'synced'
            return (
              <li key={record.idempotencyKey} className="space-y-1 rounded-md border border-border bg-white p-3">
                <p className="font-medium">
                  Farmer …{record.farmerLabel} · {record.volumeLiters} L
                </p>
                <p className="text-sm text-secondary">
                  Recorded {new Date(record.recordedAt).toLocaleString()}
                </p>
                {held ? (
                  <p>Belongs to another Collection Center. Sign in with that account to send it.</p>
                ) : (
                  <p>
                    <span className="font-medium">{STATUS_LABEL[record.status]}</span>
                    {record.status === 'failed' && record.lastError && <> · {record.lastError.message}</>}
                  </p>
                )}
                {record.status === 'synced' && record.result && (
                  <p className="text-sm">
                    Calculated by the server: NF {String(record.result.nf)}, SNF {String(record.result.snf)}, Payout
                    amount {String(record.result.payoutAmount)}
                  </p>
                )}
                {record.status === 'failed' && !held && (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={() => void retry(record.idempotencyKey)}>
                      Try again
                    </button>
                    <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={() => confirmDiscard(record)}>
                      Discard
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
