// Response shapes of the three read-only aggregate endpoints (backend ADR-0016, SRS §4.3.4, TBD-38).
// Decimals may arrive as a number or a string: show them exactly as received, never compute with them.
// collectionCenterId is a system id: never displayed, only a React key and the join key.
export type AggregateDecimal = number | string

export interface AggregatePeriod {
  from: string // yyyy-MM-dd, UTC day, inclusive
  to: string
}

export interface VolumeCenter {
  collectionCenterId: string
  name: string
  region: string
  totalVolumeLiters: AggregateDecimal
}

export interface VolumeData {
  period: AggregatePeriod
  totalVolumeLiters: AggregateDecimal
  centers: VolumeCenter[]
}

// Averages are null when there were no Intakes.
export interface QualityCenter {
  collectionCenterId: string
  name: string
  region: string
  averageFatPercent: AggregateDecimal | null
  averageSnfPercent: AggregateDecimal | null
}

export interface QualityData {
  period: AggregatePeriod
  averageFatPercent: AggregateDecimal | null
  averageSnfPercent: AggregateDecimal | null
  centers: QualityCenter[]
}

// Earned, paid and reversed are never netted.
export interface PayoutCenter {
  collectionCenterId: string
  name: string
  region: string
  earnedAmount: AggregateDecimal
  paidAmount: AggregateDecimal
  reversedAmount: AggregateDecimal
}

export interface PayoutData {
  period: AggregatePeriod
  earnedAmount: AggregateDecimal
  paidAmount: AggregateDecimal
  reversedAmount: AggregateDecimal
  centers: PayoutCenter[]
}
