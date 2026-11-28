import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../../auth/useAuth'
import { isStoragePersisted } from './queueStore'
import Pagination from '../../../components/form/Pagination'
import SavedIntakeCard from './SavedIntakeCard'
import { SAVED_INTAKE_DEFAULT_PAGE_SIZE, SAVED_INTAKE_PAGE_SIZES, pageSavedIntakes } from './savedIntakesPaging'
import type { QueuedIntake } from './queueTypes'
import { useIntakeQueue } from './useIntakeQueue'

// Below the form on /intake/new. Discard is the ONLY deletion path and needs confirmation.
export default function SavedIntakesPanel() {
  const { center } = useAuth()
  const { records, waiting, flushing, syncNow, retry, discard } = useIntakeQueue()
  const [persisted, setPersisted] = useState(true)
  const centerId = center?.collectionCenterId ?? null
  const { hash } = useLocation()
  const sectionRef = useRef<HTMLElement | null>(null)
  const [requestedPage, setRequestedPage] = useState(1)
  const [limit, setLimit] = useState<number>(SAVED_INTAKE_DEFAULT_PAGE_SIZE)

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

  // The shown page is derived (clamped) from the request, so a shrinking list never leaves an empty page.
  const { items, meta } = pageSavedIntakes(records, requestedPage, limit)
  const showControls = meta.total > SAVED_INTAKE_PAGE_SIZES[0]

  function changeLimit(next: number) {
    setLimit(next)
    setRequestedPage(1)
  }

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
      {meta.total === 0 ? (
        <p className="text-secondary">No saved Intakes yet.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((record) => (
            <SavedIntakeCard
              key={record.idempotencyKey}
              record={record}
              held={centerId !== null && record.collectionCenterId !== centerId && record.status !== 'synced'}
              onRetry={(key) => void retry(key)}
              onDiscard={confirmDiscard}
            />
          ))}
        </ul>
      )}
      {showControls && (
        <Pagination
          meta={meta}
          limit={limit}
          pageSizes={SAVED_INTAKE_PAGE_SIZES}
          onPageChange={setRequestedPage}
          onLimitChange={changeLimit}
        />
      )}
    </section>
  )
}
