import type { LoginData } from './types'

// Farmer Portal login returns the same shape as Staff login, with role "FARMER" and no ids.
export type PortalLoginData = LoginData

// Decimals may arrive as a number or a string: render as received, never compute with them.
export type Decimal = number | string

// SMS Receipt (SRS 4.3.4). Never contains the Farmer's mobile number.
export interface SmsReceipt {
  intakeId: string
  volumeLiters: Decimal
  lrClr: Decimal
  fatPercent: Decimal
  snfPercent: Decimal
  accumulatedLedgerBalance: Decimal
  deliveryTimestamp: string // ISO-8601 UTC
}

export interface VolumePoint {
  month: string // "YYYY-MM"
  totalVolumeLiters: Decimal
}

export interface QualityPoint {
  month: string
  averageFatPercent: Decimal | null // null when the month has no Intake
  averageSnfPercent: Decimal | null
}

export interface EarningsPoint {
  month: string
  earnedAmount: Decimal
  paidAmount: Decimal
  reversedAmount: Decimal
}

// One element per month, oldest first. TBD-35: bucket and average rules are assumptions.
export interface DashboardData {
  volumeTrend: VolumePoint[]
  qualityTrend: QualityPoint[]
  earningsTrend: EarningsPoint[]
}
