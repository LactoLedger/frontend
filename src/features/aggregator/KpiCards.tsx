import type { ReactNode } from 'react'
import type { PayoutData, QualityData, VolumeData } from '../../api/aggregatorTypes'
import Figure from './Figure'

interface KpiCardsProps {
  volume: VolumeData
  quality: QualityData
  payouts: PayoutData
}

function Card({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="card p-5">
      <dt className="mb-1 text-xs uppercase tracking-wide text-secondary">{label}</dt>
      <dd className="text-2xl font-extrabold tabular-nums">{children}</dd>
    </div>
  )
}

// Totals and averages are exactly what the backend sent for the whole period (all Centers, all pages).
// Paid and reversed are never netted.
export default function KpiCards({ volume, quality, payouts }: KpiCardsProps) {
  return (
    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Card label="Total volume (litres)">
        <Figure value={volume.totalVolumeLiters} />
      </Card>
      <Card label="Average Fat% / SNF%">
        <span className="block">
          Fat <Figure value={quality.averageFatPercent} />
        </span>
        <span className="block">
          SNF <Figure value={quality.averageSnfPercent} />
        </span>
      </Card>
      <Card label="Payout earned">
        <Figure value={payouts.earnedAmount} />
      </Card>
      <Card label="Disbursed">
        <Figure value={payouts.paidAmount} />
        <span className="block text-sm font-normal">
          Reversed: <Figure value={payouts.reversedAmount} />
        </span>
      </Card>
    </dl>
  )
}
