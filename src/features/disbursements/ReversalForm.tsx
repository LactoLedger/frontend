import { useState } from "react";
import { describeApiError, isApiError } from "../../api/errors";
import { createReversal, getDisbursement } from "../../api/disbursementsApi";
import type { Disbursement } from "../../api/types";
import FormMessage from "../../components/form/FormMessage";
import TextAreaField from "../../components/form/TextAreaField";
import { useOnlineStatus } from "../../hooks/useOnlineStatus";
import { useSubmitGuard } from "../../hooks/useSubmitGuard";
import { useIntentKey } from "../shared/intentKey";
import { classifyWriteError } from "../shared/writeOutcome";
import { isUnderDispute } from "./disbursementStatus";
import { REASON_MAX, validateReversalReason } from "./disbursementValidation";
import ProofUpload from "./ProofUpload";

interface Props {
  record: Disbursement;
  /** The Reversal was created (201) or replayed (200). */
  onCreated: (reversal: Disbursement) => void;
  /** The record changed on the server (for example it is not flagged any more). */
  onRecordChanged: (record: Disbursement) => void;
  /** Unknown outcome: the parent reloads the list filtered to this Farmer. */
  onUnknownOutcome: (farmerId: string) => void;
  /** The server says a Reversal already exists (409 and the record is reversed). */
  onAlreadyReversed: () => void;
}

// Admin only, DISPUTED/FLAGGED records only (REQ-FUNC-DISB.7, .9, .10).
// TBD-03: the Reversal is self-approved by the same Admin (DISB.8, currently adopted). There is no
// second approver step; if TBD-03 is decided otherwise this form gains an approval state.
// The backend IGNORES the Idempotency-Key on a Reversal (we still send it): a repeat after a
// success is a 409 "already reversed", not a replay. After an unknown outcome the Admin checks the
// list instead of retrying blindly.
export default function ReversalForm({ record, onCreated, onRecordChanged, onUnknownOutcome, onAlreadyReversed }: Props) {
  const online = useOnlineStatus();
  const { submitting, run } = useSubmitGuard();
  const intent = useIntentKey();
  const [reason, setReason] = useState(record.disputeReason ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  function handleAsk() {
    setFormError(null);
    const problem = validateReversalReason(reason);
    setReasonError(problem);
    const fileProblem = file ? null : "Choose the justification file first.";
    setFileError(fileProblem);
    if (!problem && !fileProblem) setConfirming(true);
  }

  async function handleCreate() {
    if (!file) return;
    const justificationFile = file;
    const trimmed = reason.trim();
    await run(async () => {
      setFormError(null);
      const fingerprint = [
        record.disbursementId,
        trimmed,
        justificationFile.size,
        justificationFile.lastModified,
        justificationFile.type,
      ].join("|");
      const key = intent.acquire(fingerprint);
      try {
        const reversal = await createReversal(
          record.disbursementId,
          { reason: trimmed, justificationFile },
          key,
        );
        intent.release();
        onCreated(reversal);
      } catch (caught) {
        setConfirming(false); // the reason and the file stay as they are
        const outcome = classifyWriteError(caught);
        const status = isApiError(caught) ? caught.status : undefined;
        if (outcome === "unknown") {
          // Keep the key (harmless; the server ignores it). A retry may be a 409 if it succeeded.
          setFormError("We could not confirm the Reversal. Check the list before trying again.");
          onUnknownOutcome(record.farmerId);
          return;
        }
        if (outcome === "unauthorized") {
          setFormError("Your session has ended. Log in again.");
          return;
        }
        intent.release(); // a definitive 4xx: the next attempt is a new intent
        if (status === 409) {
          try {
            const fresh = await getDisbursement(record.disbursementId);
            onRecordChanged(fresh);
            if (fresh.reversedByDisbursementId) onAlreadyReversed();
            else setFormError(describeApiError(caught));
          } catch {
            setFormError(describeApiError(caught));
          }
        } else if (status === 400) {
          try {
            const fresh = await getDisbursement(record.disbursementId);
            onRecordChanged(fresh);
            setFormError(
              isUnderDispute(fresh.status)
                ? "The server did not accept the Reversal. Check the reason and the justification file."
                : "This Disbursement must be flagged before a Reversal can be created.",
            );
          } catch {
            setFormError("The server did not accept the Reversal. Check the reason, the file and the status.");
          }
        } else if (status === 403) {
          setFormError("Only a Collection Center Admin of this Disbursement's Collection Center can create a Reversal.");
        } else if (status === 404) {
          setFormError("This Disbursement was not found.");
        } else if (status === 413) {
          setFormError("File too large. Choose a smaller file.");
        } else {
          setFormError("The Reversal could not be created. Try again.");
        }
      }
    });
  }

  return (
    <section aria-label="Create Reversal" className="space-y-3 card p-4 sm:p-5">
      <h3 className="text-lg font-bold text-primary">Create Reversal</h3>
      <TextAreaField
        label="Reason for the Reversal"
        value={reason}
        onChange={(value) => {
          setReason(value);
          if (reasonError) setReasonError(validateReversalReason(value));
          setConfirming(false);
        }}
        error={reasonError}
        maxCharacters={REASON_MAX}
        disabled={!online || submitting}
      />
      <ProofUpload
        legend="Justification file (PDF, JPEG or PNG, required)"
        disabled={!online || submitting}
        error={fileError}
        onChange={(chosen) => {
          setFile(chosen);
          setConfirming(false);
          if (chosen) setFileError(null);
        }}
      />
      <p className="rounded-md bg-accent-tint p-3">
        This will add {String(record.amount)} back to the Farmer's balance. It cannot be undone.
      </p>
      <FormMessage>{formError}</FormMessage>
      {confirming ? (
        <div role="group" aria-label="Confirm Reversal" className="space-y-2 rounded-md bg-accent-tint p-3">
          <p>Create this Reversal now?</p>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <button type="button" className="btn btn-primary w-full sm:w-auto" disabled={submitting || !online} onClick={() => void handleCreate()}>
              {submitting ? "Creating…" : "Yes, create Reversal"}
            </button>
            <button type="button" className="btn btn-secondary w-full sm:w-auto" disabled={submitting} onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn btn-primary w-full sm:w-auto" disabled={!online} onClick={handleAsk}>
          Create Reversal
        </button>
      )}
    </section>
  );
}
