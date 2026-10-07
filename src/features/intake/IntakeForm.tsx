import { useEffect, useRef, useState } from 'react'
import type { FormEvent, RefObject } from 'react'
import type { IntakeRecord } from '../../api/types'
import { useAuth } from '../../auth/useAuth'
import { useFarmerLookup } from '../farmers/useFarmerLookup'
import DecimalField from './DecimalField'
import FarmerCombobox from './FarmerCombobox'
import { saveDraft, takeDraft } from './intakeDraft'
import { submitIntake } from './intakeSubmitter'
import {
  toIntakeRequest,
  validateFarmer,
  validateFat,
  validateIntakeForm,
  validateLr,
  validateVolume,
} from './intakeValidation'
import type { IntakeField, IntakeFieldErrors, IntakeFormValues } from './intakeValidation'

const EMPTY_VALUES: IntakeFormValues = { farmer: null, volume: '', lr: '', fat: '' }
const FIELD_ORDER: IntakeField[] = ['farmer', 'volume', 'lr', 'fat']

const MESSAGES = {
  offline: 'You are offline. Saving offline arrives in the next update. Your entries are kept.',
  farmerNotFound:
    'This Farmer was not found or has no consent recorded. Refresh the Farmer list and try again.',
  forbidden: 'You cannot record Intakes for this Collection Center.',
  rejected: 'Not saved. Check your entries and try again. Your entries are kept.',
  retryable: 'Not saved. Your entries are kept. Check your connection and try again.',
  unauthorized: 'Not saved. Your entries are kept.',
}

type SubmitResult = { kind: 'created'; record: IntakeRecord } | { kind: 'created-unreadable' }

function validateOne(field: IntakeField, values: IntakeFormValues): string | null {
  switch (field) {
    case 'farmer':
      return validateFarmer(values.farmer?.farmerId ?? null)
    case 'volume':
      return validateVolume(values.volume)
    case 'lr':
      return validateLr(values.lr)
    case 'fat':
      return validateFat(values.fat)
  }
}

// One screen, no wizard (REQ-NF-USAB-4.3). No payout preview: only the server's values are shown, after saving.
export default function IntakeForm() {
  const { center, refreshCenter } = useAuth()
  const lookup = useFarmerLookup(center?.collectionCenterId ?? null)

  const [values, setValues] = useState<IntakeFormValues>(() => takeDraft() ?? EMPTY_VALUES)
  const [errors, setErrors] = useState<IntakeFieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<SubmitResult | null>(null)

  // Fields that have shown an error stay "live": revalidated on every change until the form resets.
  const liveFields = useRef(new Set<IntakeField>())
  const inFlight = useRef(false)
  const pendingFarmerFocus = useRef(false)
  const farmerRef = useRef<HTMLInputElement | null>(null)
  const volumeRef = useRef<HTMLInputElement | null>(null)
  const lrRef = useRef<HTMLInputElement | null>(null)
  const fatRef = useRef<HTMLInputElement | null>(null)
  const confirmationRef = useRef<HTMLHeadingElement | null>(null)
  const refs: Record<IntakeField, RefObject<HTMLInputElement | null>> = {
    farmer: farmerRef,
    volume: volumeRef,
    lr: lrRef,
    fat: fatRef,
  }

  useEffect(() => {
    if (result) confirmationRef.current?.focus()
    else if (pendingFarmerFocus.current) {
      pendingFarmerFocus.current = false
      farmerRef.current?.focus()
    }
  }, [result])

  function setError(field: IntakeField, message: string | null) {
    setErrors((current) => {
      const next = { ...current }
      if (message) {
        next[field] = message
        liveFields.current.add(field)
      }
      else delete next[field]
      return next
    })
  }

  // Once a field has shown an error it is revalidated on every change, so the error clears when fixed.
  function update(field: 'volume' | 'lr' | 'fat', value: string) {
    const next = { ...values, [field]: value }
    setValues(next)
    if (liveFields.current.has(field)) setError(field, validateOne(field, next))
  }

  function selectFarmer(farmer: IntakeFormValues['farmer']) {
    setValues((current) => ({ ...current, farmer }))
    setError('farmer', null)
    if (farmer) volumeRef.current?.focus()
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (inFlight.current || !center) return
    setFormError(null)

    const found = validateIntakeForm(values)
    setErrors(found)
    for (const name of FIELD_ORDER) if (found[name] !== undefined) liveFields.current.add(name)
    const firstInvalid = FIELD_ORDER.find((field) => found[field] !== undefined)
    if (firstInvalid) {
      refs[firstInvalid].current?.focus()
      return
    }
    if (!navigator.onLine) {
      setFormError(MESSAGES.offline) // Stage 3 replaces this with offline saving
      return
    }

    inFlight.current = true
    setSubmitting(true)
    try {
      const outcome = await submitIntake(toIntakeRequest(values, center.collectionCenterId))
      if (outcome.status !== 'failed') takeDraft() // saved: drop any stale draft
      if (outcome.status === 'created') {
        setResult({ kind: 'created', record: outcome.record })
      } else if (outcome.status === 'created-unreadable') {
        setResult({ kind: 'created-unreadable' })
      } else {
        const { failure } = outcome
        if (failure.kind === 'rejected') {
          if (failure.field === 'farmer') {
            setError('farmer', MESSAGES.farmerNotFound)
            farmerRef.current?.focus()
          } else {
            setFormError(failure.status === 403 ? MESSAGES.forbidden : MESSAGES.rejected)
          }
        } else if (failure.kind === 'unauthorized') {
          saveDraft(values)
          setFormError(MESSAGES.unauthorized)
        } else {
          saveDraft(values)
          setFormError(MESSAGES.retryable)
        }
      }
    } finally {
      inFlight.current = false
      setSubmitting(false)
    }
  }

  function recordAnother() {
    liveFields.current.clear()
    setValues(EMPTY_VALUES)
    setErrors({})
    setFormError(null)
    pendingFarmerFocus.current = true
    setResult(null)
  }

  if (result) {
    return (
      <section role="status" className="space-y-3 rounded-md border border-border bg-success-tint p-4">
        <h2 ref={confirmationRef} tabIndex={-1} className="text-xl font-bold text-success">
          Intake saved
        </h2>
        {result.kind === 'created' ? (
          <>
            <p className="text-sm text-secondary">Calculated by the server</p>
            <dl className="grid grid-cols-2 gap-1">
              <dt>NF</dt>
              <dd>{String(result.record.nf)}</dd>
              <dt>SNF</dt>
              <dd>{String(result.record.snf)}</dd>
              <dt>Payout amount</dt>
              <dd>{String(result.record.payoutAmount)}</dd>
            </dl>
          </>
        ) : (
          <p>The Intake was saved, but the details could not be shown. Do not enter it again.</p>
        )}
        <button type="button" className="btn btn-primary" onClick={recordAnother}>
          Record another Intake
        </button>
      </section>
    )
  }

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
      {center ? (
        <p className="font-medium">Recording for {center.name}</p>
      ) : (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md bg-accent-tint p-3">
          <p>Collection Center not loaded yet</p>
          <button type="button" className="btn btn-secondary" onClick={() => void refreshCenter()}>
            Try again
          </button>
        </div>
      )}

      <FarmerCombobox
        farmers={lookup.farmers}
        status={lookup.status}
        lastRefreshedAt={lookup.lastRefreshedAt}
        onRefresh={() => void lookup.refresh()}
        value={values.farmer}
        onSelect={selectFarmer}
        onClear={() => selectFarmer(null)}
        error={errors.farmer ?? null}
        onBlur={() => setError('farmer', validateFarmer(values.farmer?.farmerId ?? null))}
        inputRef={farmerRef}
      />

      <DecimalField
        label="Milk volume (liters)"
        value={values.volume}
        error={errors.volume ?? null}
        enterKeyHint="next"
        inputRef={volumeRef}
        onChange={(value) => update('volume', value)}
        onBlur={() => setError('volume', validateVolume(values.volume))}
        onEnter={() => lrRef.current?.focus()}
      />
      <DecimalField
        label="LR (lactometer reading)"
        value={values.lr}
        error={errors.lr ?? null}
        enterKeyHint="next"
        inputRef={lrRef}
        onChange={(value) => update('lr', value)}
        onBlur={() => setError('lr', validateLr(values.lr))}
        onEnter={() => fatRef.current?.focus()}
      />
      <DecimalField
        label="Fat %"
        value={values.fat}
        error={errors.fat ?? null}
        enterKeyHint="done"
        inputRef={fatRef}
        onChange={(value) => update('fat', value)}
        onBlur={() => setError('fat', validateFat(values.fat))}
      />

      <p role="alert" className="field-error">
        {formError}
      </p>
      <button type="submit" className="btn btn-primary w-full" disabled={submitting || !center}>
        {submitting ? 'Saving…' : 'Save Intake'}
      </button>
    </form>
  )
}
