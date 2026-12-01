import { useState } from "react";
import { isApiError } from "../../api/errors";
import { flagDisbursement, getDisbursement } from "../../api/disbursementsApi";
import type { Disbursement } from "../../api/types";
import FormMessage from "../../components/form/FormMessage";
import TextAreaField from "../../components/form/TextAreaField";
import { useOnlineStatus } from "../../hooks/useOnlineStatus";
import { useSubmitGuard } from "../../hooks/useSubmitGuard";
import { classifyWriteError } from "../shared/writeOutcome";
import { REASON_MAX, validateDisputeReason } from "./disbursementValidation";
import { statusLabel } from "./disbursementStatus";

interface Props {
  record: Disbursement;
  /** The record was flagged (the updated record). */
  onFlagged: (record: Disbursement) => void;
  /** A fresher copy of the record after an unknown outcome or a refusal. */
  onRecordChanged: (record: Disbursement) => void;
}

// Admin only, CONFIRMED records only (REQ-FUNC-DISB.6). Flagging does not change the amount or the
// Ledger. The flag call is not idempotent, so an unknown outcome reloads the record and asks the
// Admin to check before trying again.
export default function FlagForm({ record, onFlagged, onRecordChanged }: Props) {
  const online = useOnlineStatus();
  const { submitting, run } = useSubmitGuard();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  function handleAsk() {
    setFormError(null);
    const problem = validateDisputeReason(reason);
    setError(problem);
    if (!problem) setConfirming(true);
  }

  async function handleFlag() {
    await run(async () => {
      try {
        const updated = await flagDisbursement(record.disbursementId, reason.trim());
        onFlagged(updated);
      } catch (caught) {
        setConfirming(false);
        const outcome = classifyWriteError(caught);
        const status = isApiError(caught) ? caught.status : undefined;
        if (outcome === "unknown") {
          setFormError("We could not confirm the flag. Check the status of this Disbursement before trying again.");
          try {
            onRecordChanged(await getDisbursement(record.disbursementId));
          } catch {
            // the status stays as loaded; the message above already says to check
          }
        } else if (status === 400) {
          setFormError("The server did not accept the reason. Check it and try again.");
        } else if (status === 409) {
          try {
            const fresh = await getDisbursement(record.disbursementId);
            setFormError(`This Disbursement cannot be flagged now. It is: ${statusLabel(fresh.status)}.`);
            onRecordChanged(fresh);
          } catch {
            setFormError("This Disbursement cannot be flagged now. Reload and check its status.");
          }
        } else if (status === 403) {
          setFormError("Only a Collection Center Admin of this Disbursement's Collection Center can flag it.");
        } else if (status === 404) {
          setFormError("This Disbursement was not found.");
        } else {
          setFormError("The Disbursement could not be flagged. Your reason is kept. Try again.");
        }
      }
    });
  }

  return (
    <section aria-label="Flag this Disbursement" className="space-y-2 card p-4 sm:p-5">
      <h3 className="text-lg font-bold text-primary">Flag this Disbursement</h3>
      <TextAreaField
        label="Reason for the dispute"
        value={reason}
        onChange={(value) => {
          setReason(value);
          if (error) setError(validateDisputeReason(value));
          setConfirming(false);
        }}
        error={error}
        maxCharacters={REASON_MAX}
        disabled={!online || submitting}
      />
      <FormMessage>{formError}</FormMessage>
      {confirming ? (
        <div role="group" aria-label="Confirm flag" className="space-y-2 rounded-md bg-accent-tint p-3">
          <p>This marks the Disbursement as disputed. It does not change the amount or the Ledger.</p>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <button type="button" className="btn btn-primary w-full sm:w-auto" disabled={submitting || !online} onClick={() => void handleFlag()}>
              {submitting ? "Flagging…" : "Yes, flag it"}
            </button>
            <button type="button" className="btn btn-secondary w-full sm:w-auto" disabled={submitting} onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn btn-primary w-full sm:w-auto" disabled={!online} onClick={handleAsk}>
          Flag this Disbursement
        </button>
      )}
    </section>
  );
}
