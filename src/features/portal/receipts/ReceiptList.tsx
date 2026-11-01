import type { SmsReceipt } from '../../../api/portalTypes'
import { toScale2Text } from '../decimalText'
import { formatPortalTime, toUtcIso } from '../portalDateTime'

// Read-only. Only the known fields are rendered, by name; intakeId is used as a React key only.
// "LR" is the Farmer-facing name (TBD-01), never "CLR".
export default function ReceiptList({ receipts, loading }: { receipts: SmsReceipt[]; loading: boolean }) {
  return (
    <ul className="space-y-3" aria-busy={loading}>
      {receipts.map((receipt) => (
        <li key={receipt.intakeId} className="card p-4">
          <h2 className="font-semibold">
            <time dateTime={toUtcIso(receipt.deliveryTimestamp)}>{formatPortalTime(receipt.deliveryTimestamp)}</time>
          </h2>
          <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
            <dt className="text-secondary">Volume (litres)</dt>
            <dd className="text-right font-medium">{toScale2Text(receipt.volumeLiters)}</dd>
            <dt className="text-secondary">LR</dt>
            <dd className="text-right font-medium">{toScale2Text(receipt.lrClr)}</dd>
            <dt className="text-secondary">Fat %</dt>
            <dd className="text-right font-medium">{toScale2Text(receipt.fatPercent)}</dd>
            <dt className="text-secondary">SNF %</dt>
            <dd className="text-right font-medium">{toScale2Text(receipt.snfPercent)}</dd>
            <dt className="text-secondary">Balance after this delivery</dt>
            <dd className="text-right font-medium">{toScale2Text(receipt.accumulatedLedgerBalance)}</dd>
          </dl>
        </li>
      ))}
    </ul>
  )
}
