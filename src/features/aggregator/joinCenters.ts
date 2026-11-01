import type { AggregateDecimal, PayoutData, QualityData, VolumeData } from '../../api/aggregatorTypes'
import type { PageMeta } from '../../api/types'

// The three endpoints are joined by collectionCenterId, in the order of the volume response. No
// arithmetic: every value is copied as received. If the three answers do not describe the same Centers
// on the same page, the result is "mismatch" and the view shows nothing mixed.
export interface CenterRow {
  collectionCenterId: string // React key and join key only: never shown
  name: string
  region: string
  volume: AggregateDecimal
  fat: AggregateDecimal | null
  snf: AggregateDecimal | null
  earned: AggregateDecimal
  paid: AggregateDecimal
  reversed: AggregateDecimal
}

export type JoinResult = { kind: 'ok'; rows: CenterRow[] } | { kind: 'mismatch' }

export interface ReportParts {
  volume: VolumeData
  quality: QualityData
  payouts: PayoutData
  metas: [PageMeta | null, PageMeta | null, PageMeta | null]
}

const MISMATCH: JoinResult = { kind: 'mismatch' }

function sameMeta(a: PageMeta | null, b: PageMeta | null): boolean {
  if (a === null || b === null) return false
  return a.total === b.total && a.page === b.page && a.limit === b.limit
}

function sameIds(a: { collectionCenterId: string }[], b: { collectionCenterId: string }[]): boolean {
  return a.length === b.length && a.every((center, index) => center.collectionCenterId === b[index].collectionCenterId)
}

export function joinCenters({ volume, quality, payouts, metas }: ReportParts): JoinResult {
  const [first, second, third] = metas
  if (!sameMeta(first, second) || !sameMeta(first, third)) return MISMATCH
  if (!sameIds(volume.centers, quality.centers) || !sameIds(volume.centers, payouts.centers)) return MISMATCH
  const rows = volume.centers.map((center, index) => ({
    collectionCenterId: center.collectionCenterId,
    name: center.name,
    region: center.region,
    volume: center.totalVolumeLiters,
    fat: quality.centers[index].averageFatPercent,
    snf: quality.centers[index].averageSnfPercent,
    earned: payouts.centers[index].earnedAmount,
    paid: payouts.centers[index].paidAmount,
    reversed: payouts.centers[index].reversedAmount,
  }))
  return { kind: 'ok', rows }
}
