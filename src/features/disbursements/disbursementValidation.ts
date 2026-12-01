// Pure client mirror of the Disbursement rules (SRS §4.3.4, B.6). The backend stays authoritative.
// NO ledger or balance arithmetic lives here: the amount is only checked as a decimal STRING.
import type { DisbursementMethod, DisbursementRequest, FrequencyContext } from '../../api/types'
import { compareDecimal, parseDecimalString } from '../intake/decimal'

export const MAX_INTEGER_DIGITS = 13 // B.6: DECIMAL(15,2)
export const MAX_FRACTION_DIGITS = 2
export const REASON_MAX = 500 // B.6: dispute_reason VARCHAR(500); the Reversal reason uses the same limit (assumption)

const AMOUNT_MESSAGE = 'Enter the amount, more than 0, with at most 2 digits after the dot.'

export function validateAmount(text: string): string | null {
  const parsed = parseDecimalString(text)
  if (!parsed) return AMOUNT_MESSAGE
  if (parsed.integerDigits.length > MAX_INTEGER_DIGITS) return AMOUNT_MESSAGE
  if (parsed.fractionDigits.length > MAX_FRACTION_DIGITS) return AMOUNT_MESSAGE
  if (compareDecimal(text, '0') !== 1) return AMOUNT_MESSAGE
  return null
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

// A real calendar date. There is NO future-date or age rule: the SRS has none. The text must
// survive a round trip through Date (so 2026-02-30 is refused), without any number conversion.
export function validateDate(text: string): string | null {
  const trimmed = text.trim()
  const message = 'Enter a real date, for example 2026-03-31.'
  if (!DATE_PATTERN.test(trimmed) || trimmed < '0001-01-01') return message
  const parsed = new Date(`${trimmed}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return message
  return parsed.toISOString().slice(0, 10) === trimmed ? null : message
}

export function validateMethod(value: string | null): string | null {
  return value === 'BANK' || value === 'CASH' ? null : 'Choose Bank or Cash.'
}

export function validateFrequency(value: string | null): string | null {
  return value === 'WEEKLY' || value === 'MONTHLY' ? null : 'The payment frequency is not loaded. Try again.'
}

export function validateDisputeReason(text: string): string | null {
  const trimmed = text.trim()
  if (trimmed === '') return 'Write the reason for the dispute.'
  if (trimmed.length > REASON_MAX) return `Keep the reason to ${REASON_MAX} characters or fewer.`
  return null
}

// Assumption: the Reversal reason has the same 500 character limit as the dispute reason.
export function validateReversalReason(text: string): string | null {
  const trimmed = text.trim()
  if (trimmed === '') return 'Write the reason for the Reversal.'
  if (trimmed.length > REASON_MAX) return `Keep the reason to ${REASON_MAX} characters or fewer.`
  return null
}

export function validateFarmerChoice(farmerId: string | null): string | null {
  return farmerId ? null : 'Choose a Farmer.'
}

export interface DisbursementFormValues {
  farmerId: string
  method: DisbursementMethod
  amount: string
  date: string
  frequencyContext: FrequencyContext
}

// The ONLY place the amount string becomes a JSON number. At most 13 + 2 digits, so the double
// prints back as the same decimal (property-tested).
export function toDisbursementRequest(values: DisbursementFormValues): DisbursementRequest {
  return {
    farmerId: values.farmerId,
    method: values.method,
    amount: Number(values.amount.trim()),
    date: values.date.trim(),
    frequencyContext: values.frequencyContext,
  }
}

// The device's LOCAL calendar date as YYYY-MM-DD. toISOString().slice(0, 10) would be the UTC date,
// which is the wrong day in Sri Lanka (UTC+5:30) between 00:00 and 05:30.
// `offsetMinutes` (minutes EAST of UTC) is injectable so tests need not change the machine timezone.
export function todayLocalIsoDate(
  now: Date,
  offsetMinutes: number = -now.getTimezoneOffset(),
): string {
  const local = new Date(now.getTime() + offsetMinutes * 60000)
  const year = String(local.getUTCFullYear()).padStart(4, '0')
  const month = String(local.getUTCMonth() + 1).padStart(2, '0')
  const day = String(local.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
