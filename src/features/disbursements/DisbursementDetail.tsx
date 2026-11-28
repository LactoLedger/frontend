import { useEffect, useRef, useState } from "react";
import { isApiError } from "../../api/errors";
import { getDisbursement } from "../../api/disbursementsApi";
import type { Disbursement } from "../../api/types";
import FormMessage from "../../components/form/FormMessage";
import StatusChip from "../../components/form/StatusChip";
import { formatTime } from "../farmers/management/labels";
import { ACTION_LABELS, allowedActions, isUnderDispute, statusLabel, statusTone } from "./disbursementStatus";
import type { DisbursementAction } from "./disbursementStatus";
import FlagForm from "./FlagForm";
import { amountText, frequencyLabel, methodLabel, shortId } from "./labels";
import ProofUploadStep from "./ProofUploadStep";
import ReversalForm from "./ReversalForm";

interface Props {
  id: string;
  /** Every record we know about (loaded page plus records changed in this session). */
  known: Disbursement[];
  isAdmin: boolean;
  mobile: string | null;
  onClose: () => void;
  /** Remember a fresher copy of a record (the view also reloads the list after a write). */
  onRecordChanged: (record: Disbursement, reloadList: boolean) => void;
  onShowHistory: (farmerId: string) => void;
  onUnknownOutcome: (farmerId: string) => void;
}

type Fetched = { id: string; record: Disbursement } | { id: string; notFound: true };

// The audit chain: original, dispute reason, Reversal. The schema does NOT link a correcting
// (new) Disbursement to the Reversal, so "Show this Farmer's history" lists the Farmer's records
// in date order instead (docs/api-assumptions.md).
export default function DisbursementDetail({
  id,
  known,
  isAdmin,
  mobile,
  onClose,
  onRecordChanged,
  onShowHistory,
  onUnknownOutcome,
}: Props) {
  const [fetched, setFetched] = useState<Fetched | null>(null);
  const [fetchedOriginal, setFetchedOriginal] = useState<Disbursement | null>(null);
  const [panel, setPanel] = useState<DisbursementAction | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const sectionRef = useRef<HTMLElement>(null);

  // The panel sits above a long list: bring it into view and move focus to it when it opens.
  useEffect(() => {
    sectionRef.current?.scrollIntoView?.({ block: "start" });
    sectionRef.current?.focus();
  }, [id]);

  const knownRecord = known.find((item) => item.disbursementId === id) ?? null;
  const ownFetch = fetched && fetched.id === id ? fetched : null;
  const record = knownRecord ?? (ownFetch && "record" in ownFetch ? ownFetch.record : null);

  // A record that is not on the loaded page (for example opened from a shared link) is fetched.
  const needsFetch = knownRecord === null;
  useEffect(() => {
    if (!needsFetch) return;
    const controller = new AbortController();
    getDisbursement(id, controller.signal)
      .then((record) => {
        if (!controller.signal.aborted) setFetched({ id, record });
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        if (isApiError(caught) && caught.status === 404) setFetched({ id, notFound: true });
      });
    return () => controller.abort();
  }, [id, needsFetch]);

  const originalId = record?.reversalOfDisbursementId ?? null;
  const originalKnown = originalId ? (known.find((item) => item.disbursementId === originalId) ?? null) : null;
  useEffect(() => {
    if (!originalId || originalKnown) return;
    const controller = new AbortController();
    getDisbursement(originalId, controller.signal)
      .then((found) => {
        if (!controller.signal.aborted) setFetchedOriginal(found);
      })
      .catch(() => undefined); // the chain then shows the short id only
    return () => controller.abort();
  }, [originalId, originalKnown]);

  if (!record) {
    return (
      <section ref={sectionRef} tabIndex={-1} aria-label="Disbursement details" className="space-y-2 card p-4 sm:p-5">
        {ownFetch && "notFound" in ownFetch ? (
          <FormMessage>This Disbursement was not found.</FormMessage>
        ) : (
          <p role="status">Loading the Disbursement…</p>
        )}
        <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={onClose}>
          Close
        </button>
      </section>
    );
  }

  const original = originalId ? (originalKnown ?? fetchedOriginal) : record;
  const reversal = originalId ? record : known.find((item) => item.reversalOfDisbursementId === id);
  const actions = allowedActions(record).filter((action) => !(action === "reversal" && reversal));
  const showChain = Boolean(originalId || reversal || isUnderDispute(record.status) || record.disputeReason);
  const chainReason = original?.disputeReason ?? (originalId ? null : record.disputeReason);

  return (
    <section ref={sectionRef} tabIndex={-1} aria-label="Disbursement details" className="space-y-4 card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="min-w-0 break-words text-lg font-bold text-primary">Disbursement {shortId(record.disbursementId)}</h2>
        <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={onClose}>
          Close details
        </button>
      </div>
      <p>
        <StatusChip tone={statusTone(record.status)}>{statusLabel(record.status)}</StatusChip>
      </p>
      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Field label="Farmer" value={mobile ?? "Farmer not in the saved list"} />
        <Field label="Method" value={methodLabel(record.method)} />
        <Field label="Amount" value={amountText(record)} />
        <Field label="Date" value={record.date ?? "Not recorded"} />
        <Field label="Frequency" value={frequencyLabel(record.frequencyContext)} />
        <Field label="Recorded" value={record.createdAt ? formatTime(record.createdAt) : "Not recorded"} />
        {record.disputeReason && <Field label="Dispute reason" value={record.disputeReason} />}
      </dl>

      {showChain && (
        <div>
          <h3 className="font-medium">Audit chain</h3>
          <ol aria-label="Audit chain" className="list-decimal space-y-1 break-words pl-6">
            <li>
              Original Disbursement {originalId ? shortId(originalId) : shortId(record.disbursementId)}
              {original ? `: ${amountText(original)}, ${statusLabel(original.status)}` : ""}
            </li>
            {chainReason && <li>Dispute reason: {chainReason}</li>}
            <li>
              {reversal
                ? `Reversal ${shortId(reversal.disbursementId)}: ${amountText(reversal)}, ${statusLabel(reversal.status)}`
                : "No Reversal yet"}
            </li>
          </ol>
          {originalId && <p className="text-sm">This record reverses {shortId(originalId)}.</p>}
          {!originalId && reversal && <p className="text-sm">Reversed by {shortId(reversal.disbursementId)}.</p>}
        </div>
      )}

      <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={() => onShowHistory(record.farmerId)}>
        Show this Farmer's history
      </button>

      {notice && <FormMessage tone="success">{notice}</FormMessage>}

      {!isAdmin ? (
        <p className="rounded-md bg-primary-tint p-3">Only a Collection Center Admin can change a Disbursement</p>
      ) : (
        <div className="space-y-3">
          {actions.length > 0 && (
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              {actions.map((action) => (
                <button
                  key={action}
                  type="button"
                  className="btn btn-primary w-full sm:w-auto"
                  aria-expanded={panel === action}
                  onClick={() => {
                    setNotice(null);
                    setPanel(panel === action ? null : action);
                  }}
                >
                  {ACTION_LABELS[action]}
                </button>
              ))}
            </div>
          )}
          {/* A panel stays open after a refused or unknown result so its message is not lost. */}
          {panel === "upload-proof" && (
            <ProofUploadStep
              record={record}
              onRecordChanged={(fresh) => onRecordChanged(fresh, true)}
            />
          )}
          {panel === "flag" && (
            <FlagForm
              record={record}
              onRecordChanged={(fresh) => onRecordChanged(fresh, true)}
              onFlagged={(updated) => {
                onRecordChanged(updated, true);
                setPanel(null);
                setNotice(`Flagged. This Disbursement is now ${statusLabel(updated.status)}.`);
              }}
            />
          )}
          {panel === "reversal" && !reversal && (
            <ReversalForm
              record={record}
              onRecordChanged={(fresh) => onRecordChanged(fresh, true)}
              onUnknownOutcome={onUnknownOutcome}
              onCreated={(created) => {
                onRecordChanged(created, true);
                setPanel(null);
                setNotice("Reversal created. It is linked to this Disbursement in the audit chain.");
              }}
            />
          )}
        </div>
      )}
    </section>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-secondary">{label}</dt>
      <dd className="break-words">{value}</dd>
    </div>
  );
}
