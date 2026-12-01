import { useEffect, useRef, useState } from "react";
import { isApiError } from "../../api/errors";
import { getDisbursement } from "../../api/disbursementsApi";
import type { Disbursement } from "../../api/types";
import FormMessage from "../../components/form/FormMessage";
import StatusChip from "../../components/form/StatusChip";
import { formatTime } from "../farmers/management/labels";
import { toUtcIso } from "../portal/portalDateTime";
import AuditChain from "./AuditChain";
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
  /** Bumped by the view on every record change: the record (and its history) is read again. */
  refreshCount: number;
  isAdmin: boolean;
  mobile: string | null;
  onClose: () => void;
  /** Remember a fresher copy of a record (the view also reloads the list after a write). */
  onRecordChanged: (record: Disbursement, reloadList: boolean) => void;
  onShowHistory: (farmerId: string) => void;
  onUnknownOutcome: (farmerId: string) => void;
}

type Fetched = { id: string; record: Disbursement } | { id: string; notFound: true };

// The audit chain (AuditChain.tsx): original, dispute reason, Reversal, later Disbursements.
export default function DisbursementDetail({
  id,
  known,
  refreshCount,
  isAdmin,
  mobile,
  onClose,
  onRecordChanged,
  onShowHistory,
  onUnknownOutcome,
}: Props) {
  const [fetched, setFetched] = useState<Fetched | null>(null);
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
  // The server's copy is read on open and whenever the view reports a change; it is preferred over
  // the known copy (list rows and write responses lack some fields).
  const freshRecord = ownFetch && "record" in ownFetch ? ownFetch.record : null;
  const record = freshRecord ?? knownRecord;

  useEffect(() => {
    const controller = new AbortController();
    getDisbursement(id, controller.signal)
      .then((found) => {
        if (!controller.signal.aborted) setFetched({ id, record: found });
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        if (isApiError(caught) && caught.status === 404) setFetched({ id, notFound: true });
      });
    return () => controller.abort();
  }, [id, refreshCount]);

  if (!record || (ownFetch && "notFound" in ownFetch)) {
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

  const originalId = record.reversalOfDisbursementId ?? null;
  const reversedBy =
    record.reversedByDisbursementId ??
    known.find((item) => item.reversalOfDisbursementId === id)?.disbursementId ??
    null;
  const actions = allowedActions(record).filter((action) => !(action === "reversal" && reversedBy));
  const showChain = Boolean(originalId || reversedBy || isUnderDispute(record.status) || record.disputeReason);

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
        <Field label="Recorded" value={record.createdAt ? formatTime(toUtcIso(record.createdAt)) : "Not recorded"} />
        {record.disputeReason && <Field label="Dispute reason" value={record.disputeReason} />}
      </dl>

      {showChain && <AuditChain record={record} known={known} isAdmin={isAdmin} refreshCount={refreshCount} />}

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
          {panel === "reversal" && !reversedBy && (
            <ReversalForm
              record={record}
              onRecordChanged={(fresh) => onRecordChanged(fresh, true)}
              onUnknownOutcome={onUnknownOutcome}
              onAlreadyReversed={() => {
                setPanel(null);
                setNotice("A Reversal already exists for this Disbursement.");
              }}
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
