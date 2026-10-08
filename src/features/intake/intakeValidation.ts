// Pure client mirror of the rejection rules in REQ-FUNC-PRICE.7. The backend stays authoritative.
// Rejecting more than 2 decimals is an assumption from the DECIMAL(x,2) columns (SRS B.4); see docs/api-assumptions.md.
import type { IntakeRequest } from '../../api/types'
import { compareDecimal, parseDecimalString } from './decimal'

import type { SelectedFarmer } from '../farmers/selectedFarmer'

export type { SelectedFarmer }

export interface IntakeFormValues {
  farmer: SelectedFarmer | null
  volume: string
  lr: string
  fat: string
}

export type IntakeField = 'farmer' | 'volume' | 'lr' | 'fat'
export type IntakeFieldErrors = Partial<Record<IntakeField, string>>

const MAX_FRACTION_DIGITS = 2
const DECIMALS_MESSAGE = 'Use a dot for decimals, up to 2 digits after the dot.'
const FORMAT_MESSAGE = 'Use digits only. Use a dot for decimals, up to 2 digits after the dot.'

interface FieldRule {
  maxIntegerDigits: number
  required: string
  negative: string
  outOfRange: (value: string) => string | null
}

function validateDecimalField(text: string, rule: FieldRule): string | null {
  if (text.trim() === '') return rule.required
  const parsed = parseDecimalString(text)
  if (!parsed) return text.trim().startsWith('-') ? rule.negative : FORMAT_MESSAGE
  if (parsed.fractionDigits.length > MAX_FRACTION_DIGITS) return DECIMALS_MESSAGE
  if (parsed.integerDigits.length > rule.maxIntegerDigits) {
    return `Use at most ${rule.maxIntegerDigits} digits before the dot.`
  }
  return rule.outOfRange(text)
}

const VOLUME_MESSAGE = 'Enter the milk volume in liters, more than 0.'
const FAT_MESSAGE = 'Fat % must be between 0 and 100.'

export function validateFarmer(selectedFarmerId: string | null): string | null {
  return selectedFarmerId ? null : 'Choose a Farmer from the list.'
}

export function validateVolume(text: string): string | null {
  return validateDecimalField(text, {
    maxIntegerDigits: 8,
    required: VOLUME_MESSAGE,
    negative: VOLUME_MESSAGE,
    outOfRange: (value) => (compareDecimal(value, '0') > 0 ? null : VOLUME_MESSAGE),
  })
}

export function validateLr(text: string): string | null {
  return validateDecimalField(text, {
    maxIntegerDigits: 4,
    required: 'Enter the LR (lactometer reading).',
    negative: 'LR cannot be negative.',
    outOfRange: () => null,
  })
}

export function validateFat(text: string): string | null {
  return validateDecimalField(text, {
    maxIntegerDigits: 3,
    required: FAT_MESSAGE,
    negative: FAT_MESSAGE,
    outOfRange: (value) => (compareDecimal(value, '100') <= 0 ? null : FAT_MESSAGE),
  })
}

export function validateIntakeForm(values: IntakeFormValues): IntakeFieldErrors {
  const errors: IntakeFieldErrors = {}
  const checks: [IntakeField, string | null][] = [
    ['farmer', validateFarmer(values.farmer?.farmerId ?? null)],
    ['volume', validateVolume(values.volume)],
    ['lr', validateLr(values.lr)],
    ['fat', validateFat(values.fat)],
  ]
  for (const [field, message] of checks) {
    if (message) errors[field] = message
  }
  return errors
}

// The ONLY place a decimal string becomes a number. Exact for the validated ranges: at most
// 10 significant digits (8+2, 4+2, 3+2) is far below 2^53, and JSON.stringify prints the same
// digits back. No arithmetic is done on the result. Call only after validation passed.
function decimalToNumber(text: string): number {
  return Number(text.trim())
}

export interface IntakeStrings {
  farmerId: string
  collectionCenterId: string
  volume: string
  lr: string
  fat: string
}

// Used by the online form path and by the queue sync (page and Service Worker).
export function toIntakeRequestFromStrings(strings: IntakeStrings): IntakeRequest {
  return {
    farmerId: strings.farmerId,
    collectionCenterId: strings.collectionCenterId,
    volumeLiters: decimalToNumber(strings.volume),
    lr: decimalToNumber(strings.lr),
    fatPercent: decimalToNumber(strings.fat),
  }
}

export function toIntakeRequest(
  values: IntakeFormValues,
  collectionCenterId: string,
): IntakeRequest {
  if (!values.farmer) throw new Error('toIntakeRequest needs a validated Farmer')
  return toIntakeRequestFromStrings({
    farmerId: values.farmer.farmerId,
    collectionCenterId,
    volume: values.volume,
    lr: values.lr,
    fat: values.fat,
  })
}
