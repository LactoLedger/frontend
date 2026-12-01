import { useEffect, useState } from "react";
import { getDisbursement, getDisbursementHistory } from "../../api/disbursementsApi";
import type { Disbursement, DisbursementHistoryEntry } from "../../api/types";
import { statusLabel } from "./disbursementStatus";
import { amountText, shortId } from "./labels";

interface Props {
  record: Disbursement;
  /** Every record we know about (loaded page plus records changed in this session). */
  known: Disbursement[];
  isAdmin: boolean;
  /** Bumped by the view on every record change: the history is read again. */
  refreshCount: number;
}

type Loaded = { id: string; refresh: number; entries: DisbursementHistoryEntry[] | null };

// Admin only: the server's audit history (GET /disbursements/:id/history). A failure, or a Staff
// caller, gives null and the chain is built from the record's own fields instead.
function useDisbursementHistory(id: string, enabled: boolean, refreshCount: number) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    getDisbursementHistory(id, controller.signal)
      .then((entries) => {
        if (!controller.signal.aborted) setLoaded({ id, refresh: refreshCount, entries });
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoaded({ id, refresh: refreshCount, entries: null });
      });
    return () => controller.abort();
  }, [id, enabled, refreshCount]);
  // An older answer is not shown while a newer one is on its way.
  return enabled && loaded && loaded.id === id && loaded.refresh === refreshCount ? loaded.entries : null;
}

// The original of a Reversal, when it is not among the known records.
function useOriginal(originalId: string | null, known: Disbursement[]) {
  const [fetched, setFetched] = useState<Disbursement | null>(null);
  const knownOriginal = originalId ? (known.find((item) => item.disbursementId === originalId) ?? null) : null;
  useEffect(() => {
    if (!originalId || knownOriginal) return;
    const controller = new AbortController();
    getDisbursement(originalId, controller.signal)
      .then((found) => {
        if (!controller.signal.aborted) setFetched(found);
      })
      .catch(() => undefined); // the chain then shows the short id only
    return () => controller.abort();
  }, [originalId, knownOriginal]);
  return knownOriginal ?? (fetched && fetched.disbursementId === originalId ? fetched : null);
}

type Summary = Pick<Disbursement, "disbursementId" | "amount" | "status"> & { disputeReason?: string | null };

const describe = (item: Summary) => `${amountText(item)}, ${statusLabel(item.status)}`;

export default function AuditChain({ record, known, isAdmin, refreshCount }: Props) {
  const originalId = record.reversalOfDisbursementId ?? null;
  const history = useDisbursementHistory(record.disbursementId, isAdmin, refreshCount);
  const ownOriginal = useOriginal(originalId, known);

  const historyOriginal = history?.find((entry) => entry.role === "ORIGINAL") ?? null;
  const historyReversal = history?.find((entry) => entry.role === "REVERSAL") ?? null;
  const later = history?.filter((entry) => entry.role === "SUBSEQUENT_DISBURSEMENT") ?? [];

  let original: Summary | null;
  let reversal: Summary | null;
  let reversalId: string | null;
  if (history && historyOriginal) {
    original = historyOriginal;
    reversal = historyReversal;
    reversalId = historyReversal?.disbursementId ?? null;
  } else {
    original = originalId ? ownOriginal : record;
    reversalId = originalId
      ? record.disbursementId
      : (record.reversedByDisbursementId ??
        known.find((item) => item.reversalOfDisbursementId === record.disbursementId)?.disbursementId ??
        null);
    reversal = originalId ? record : (known.find((item) => item.disbursementId === reversalId) ?? null);
  }
  const shownOriginalId = history && historyOriginal ? historyOriginal.disbursementId : (originalId ?? record.disbursementId);
  const reason = original?.disputeReason ?? (originalId ? null : record.disputeReason);

  return (
    <div>
      <h3 className="font-medium">Audit chain</h3>
      <ol aria-label="Audit chain" className="list-decimal space-y-1 break-words pl-6">
        <li>
          Original Disbursement {shortId(shownOriginalId)}
          {original ? `: ${describe(original)}` : ""}
        </li>
        {reason && <li>Dispute reason: {reason}</li>}
        <li>
          {reversal
            ? `Reversal ${shortId(reversal.disbursementId)}: ${describe(reversal)}`
            : reversalId
              ? `Reversal ${shortId(reversalId)}`
              : "No Reversal yet"}
        </li>
        {later.map((entry) => (
          <li key={entry.disbursementId}>
            Later Disbursement {shortId(entry.disbursementId)}: {describe(entry)}
          </li>
        ))}
      </ol>
      {later.length > 0 && (
        <p className="text-sm">
          Later Disbursements are matched by Farmer and date only, so they may be unrelated to this Reversal.
        </p>
      )}
      {originalId && <p className="text-sm">This record reverses {shortId(originalId)}.</p>}
      {!originalId && reversalId && <p className="text-sm">Reversed by {shortId(reversalId)}.</p>}
    </div>
  );
}
