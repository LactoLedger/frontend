import type { Disbursement } from "../../api/types";
import StatusChip from "../../components/form/StatusChip";
import { statusLabel, statusTone } from "./disbursementStatus";
import { amountText, frequencyLabel, methodLabel, shortId } from "./labels";

interface Props {
  items: Disbursement[];
  /** Every record we know about (loaded page plus records changed in this session). */
  known: Disbursement[];
  mobileById: Map<string, string>;
  selectedId: string;
  loading: boolean;
  onSelect: (id: string) => void;
}

// Each Disbursement is a card, which also reads well on a phone. Everything is shown as received.
export default function DisbursementList({ items, known, mobileById, selectedId, loading, onSelect }: Props) {
  return (
    <ul className="space-y-3" aria-busy={loading}>
      {items.map((record) => {
        const original = record.reversalOfDisbursementId;
        // Derived from the loaded records only; the detail panel fetches the other side if needed.
        const reversedBy = known.find((other) => other.reversalOfDisbursementId === record.disbursementId);
        return (
          <li key={record.disbursementId} className="space-y-2 card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 break-words font-medium">
                Farmer {mobileById.get(record.farmerId) ?? "not in the saved list"}
              </p>
              <StatusChip tone={statusTone(record.status)}>{statusLabel(record.status)}</StatusChip>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm lg:grid-cols-4">
              <div className="min-w-0">
                <dt className="text-secondary">Method</dt>
                <dd className="break-words">{methodLabel(record.method)}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-secondary">Amount</dt>
                <dd className="break-words">{amountText(record)}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-secondary">Date</dt>
                <dd className="break-words">{record.date ?? "Not recorded"}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-secondary">Frequency</dt>
                <dd className="break-words">{frequencyLabel(record.frequencyContext)}</dd>
              </div>
            </dl>
            {original && <p className="text-sm">Reverses {shortId(original)}</p>}
            {reversedBy && <p className="text-sm">Reversed by {shortId(reversedBy.disbursementId)}</p>}
            <button
              type="button"
              className="btn btn-secondary w-full sm:w-auto"
              aria-label={`View details of Disbursement ${shortId(record.disbursementId)}`}
              aria-current={selectedId === record.disbursementId ? "true" : undefined}
              onClick={() => onSelect(record.disbursementId)}
            >
              View details
            </button>
          </li>
        );
      })}
    </ul>
  );
}
