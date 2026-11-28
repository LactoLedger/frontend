import { useEffect, useRef, useState } from 'react'
import type { FormEvent, RefObject } from 'react'
import type { IntakeRecord } from '../../api/types'
import { useAuth } from '../../auth/useAuth'
import FarmerCombobox from '../farmers/FarmerCombobox'
import { useFarmerLookup } from '../farmers/useFarmerLookup'
import DecimalField from './DecimalField'
import { armDrafts, clearDraft, peekDraft, saveDraft } from './intakeDraft'
import { saveIntake } from './intakeSubmitter'
import {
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
  farmerNotFound:
    'This Farmer was not found or has no consent recorded. Refresh the Farmer list and try again.',
  forbidden: 'You cannot record Intakes for this Collection Center.',
  rejected: 'Not saved. Check your entries and try again. Your entries are kept.',
  notSaved: 'Could not save on this device. Try again.',
  queuedOffline: 'Saved on this device. It will be sent when you are back online.',
  queuedAuth: 'Saved on this device. Sign in again to send it.',
  queuedRetry: 'Saved on this device. It will be sent automatically.',
}

type SubmitResult =
  | { kind: 'created'; record: IntakeRecord }
  | { kind: 'created-unreadable' }
  | { kind: 'queued'; message: string }

const isDirty = (values: IntakeFormValues) =>
  values.farmer !== null || values.volume !== '' || values.lr !== '' || values.fat !== ''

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

  const [values, setValues] = useState<IntakeFormValues>(() => peekDraft() ?? EMPTY_VALUES)
  const [errors, setErrors] = useState<IntakeFieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<SubmitResult | null>(null)

  // Fields that have shown an error stay "live": revalidated on every change until the form resets.
  const liveFields = useRef(new Set<IntakeField>())
  const valuesRef = useRef(values)
  const savedRef = useRef(false) // an Intake from this form is safely stored: no draft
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

  // Draft (memory only): picked up at init, cleared once mounted, saved again if the form is
  // torn down with unsaved typed values (session expiry, navigation).
  useEffect(() => {
    valuesRef.current = values
  })
  useEffect(() => {
    armDrafts()
    clearDraft()
  }, [])
  useEffect(
    () => () => {
      if (!savedRef.current && isDirty(valuesRef.current)) saveDraft(valuesRef.current)
    },
    [],
  )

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
    if (farmer) volumeRef.current?.focus()
    setError('farmer', null) // after focus(): the combobox onBlur fires synchronously with the stale (null) Farmer and would set the error again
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
    inFlight.current = true
    setSubmitting(true)
    try {
      const outcome = await saveIntake(values, center, undefined, () => {
        savedRef.current = true // write-ahead done: the Intake is on this device
        clearDraft()
      })
      if (outcome.status === 'created') {
        setResult({ kind: 'created', record: outcome.record })
      } else if (outcome.status === 'created-unreadable') {
        setResult({ kind: 'created-unreadable' })
      } else if (outcome.status === 'queued') {
        setResult({
          kind: 'queued',
          message:
            outcome.reason === 'offline'
              ? MESSAGES.queuedOffline
              : outcome.reason === 'auth'
                ? MESSAGES.queuedAuth
                : MESSAGES.queuedRetry,
        })
      } else if (outcome.status === 'rejected') {
        savedRef.current = false
        if (outcome.field === 'farmer') {
          setError('farmer', MESSAGES.farmerNotFound)
          farmerRef.current?.focus()
        } else {
          setFormError(outcome.httpStatus === 403 ? MESSAGES.forbidden : MESSAGES.rejected)
        }
      } else {
        setFormError(MESSAGES.notSaved)
      }
    } finally {
      inFlight.current = false
      setSubmitting(false)
    }
  }

  function recordAnother() {
    liveFields.current.clear()
    savedRef.current = false
    clearDraft()
    setValues(EMPTY_VALUES)
    setErrors({})
    setFormError(null)
    pendingFarmerFocus.current = true
    setResult(null)
  }

  if (result) {
    return (
      <section role="status" className="card space-y-3 !bg-success-tint p-6">
        <h2 ref={confirmationRef} tabIndex={-1} className="text-xl font-bold text-success">
          {result.kind === 'queued' ? 'Saved on this device' : 'Intake saved'}
        </h2>
        {result.kind === 'queued' ? (
          <p>{result.message}</p>
        ) : result.kind === 'created' ? (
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
    <form noValidate onSubmit={(event) => void handleSubmit(event)} className="card space-y-4 p-6">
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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
      </div>
      <div className="sm:w-1/2">
      <DecimalField
        label="Fat %"
        value={values.fat}
        error={errors.fat ?? null}
        enterKeyHint="done"
        inputRef={fatRef}
        onChange={(value) => update('fat', value)}
        onBlur={() => setError('fat', validateFat(values.fat))}
      />

      </div>

      <p role="alert" className="field-error">
        {formError}
      </p>
      <button type="submit" className="btn btn-primary w-full" disabled={submitting || !center}>
        {submitting ? 'Saving…' : 'Record intake'}
      </button>
    </form>
  )
}
