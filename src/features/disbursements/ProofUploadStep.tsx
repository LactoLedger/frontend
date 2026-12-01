import { useState } from "react";
import { describeApiError, isApiError } from "../../api/errors";
import { getDisbursement, uploadProofOfPayment } from "../../api/disbursementsApi";
import type { Disbursement } from "../../api/types";
import FormMessage from "../../components/form/FormMessage";
import StatusChip from "../../components/form/StatusChip";
import { useOnlineStatus } from "../../hooks/useOnlineStatus";
import { useSubmitGuard } from "../../hooks/useSubmitGuard";
import { classifyWriteError } from "../shared/writeOutcome";
import { allowedActions, statusLabel, statusTone } from "./disbursementStatus";
import ProofUpload from "./ProofUpload";

interface Props {
  record: Disbursement;
  /** Called with every fresher copy of the record (after a reload or after the upload). */
  onRecordChanged: (record: Disbursement) => void;
  /** Called when the Disbursement is CONFIRMED. */
  onConfirmed?: (record: Disbursement) => void;
}

type Notice = { tone: "error" | "success" | "info"; text: string } | null;

// Admin only (REQ-FUNC-DISB.3 to .5). Online only: there is no offline queue for Proof of Payment.
// The final action is irreversible, so it takes a two-step confirm.
export default function ProofUploadStep({ record, onRecordChanged, onConfirmed }: Props) {
  const online = useOnlineStatus();
  const { submitting, run } = useSubmitGuard();
  const [current, setCurrent] = useState(record);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  // True when the status could not be re-read after an unknown outcome: no blind retry.
  const [needsCheck, setNeedsCheck] = useState(false);

  const confirmed = current.status === "CONFIRMED";
  const canUpload = allowedActions(current).includes("upload-proof") && !needsCheck;

  function adopt(fresh: Disbursement) {
    setCurrent(fresh);
    onRecordChanged(fresh);
    if (fresh.status === "CONFIRMED") onConfirmed?.(fresh);
  }

  // Re-reads the record. Returns it, or null when it could not be read.
  async function reload(): Promise<Disbursement | null> {
    try {
      const fresh = await getDisbursement(current.disbursementId);
      adopt(fresh);
      setNeedsCheck(false);
      return fresh;
    } catch {
      setNeedsCheck(true);
      return null;
    }
  }

  function handleAsk() {
    setNotice(null);
    if (!file) {
      setFileError("Choose a Proof of Payment file first.");
      return;
    }
    setFileError(null);
    setConfirming(true);
  }

  async function handleCheckStatus() {
    await run(async () => {
      const fresh = await reload();
      setNotice(
        fresh
          ? fresh.status === "CONFIRMED"
            ? { tone: "success", text: "The Proof of Payment was received. The Disbursement is Confirmed." }
            : { tone: "info", text: `The Disbursement is now: ${statusLabel(fresh.status)}.` }
          : { tone: "error", text: "Could not check the status. Try again when you are connected." },
      );
    });
  }

  async function handleUpload() {
    if (!file) return;
    await run(async () => {
      setNotice(null);
      try {
        const updated = await uploadProofOfPayment(current.disbursementId, file);
        adopt(updated);
        setConfirming(false);
        setFile(null);
        setNotice({ tone: "success", text: "Proof of Payment uploaded. The Disbursement is Confirmed." });
      } catch (caught) {
        setConfirming(false); // the chosen file stays in memory
        const outcome = classifyWriteError(caught);
        const status = isApiError(caught) ? caught.status : undefined;
        if (outcome === "unknown") {
          // DO NOT offer a blind retry: find out whether the server got it.
          const fresh = await reload();
          if (fresh?.status === "CONFIRMED") {
            setNotice({ tone: "success", text: "Proof of Payment uploaded. The Disbursement is Confirmed." });
          } else {
            setNotice({
              tone: "error",
              text: "We could not confirm the upload. Check the status below, then try again.",
            });
          }
        } else if (status === 409) {
          const fresh = await reload();
          // 409 is "not awaiting proof" OR "balance too low": the re-read tells which.
          setNotice(
            fresh?.status === "CONFIRMED"
              ? { tone: "success", text: "This Disbursement was already Confirmed." }
              : fresh?.status === "INITIATED"
                ? {
                    tone: "error",
                    text: `${describeApiError(caught)} The Disbursement is still waiting for a Proof of Payment.`,
                  }
                : {
                    tone: "error",
                    text: fresh
                      ? `This Disbursement no longer accepts a Proof of Payment. It is now: ${statusLabel(fresh.status)}.`
                      : "This Disbursement does not accept a Proof of Payment now. Check the status.",
                  },
          );
        } else if (status === 413) {
          setNotice({ tone: "error", text: "File too large. Choose a smaller file." });
        } else if (status === 400) {
          setNotice({ tone: "error", text: "The server did not accept this file. Choose a PDF, JPEG or PNG file." });
        } else if (status === 403) {
          setNotice({
            tone: "error",
            text: "Only a Collection Center Admin of this Disbursement's Collection Center can upload a Proof of Payment.",
          });
        } else if (status === 404) {
          setNotice({ tone: "error", text: "This Disbursement was not found." });
        } else if (outcome === "unauthorized") {
          setNotice({ tone: "error", text: "Your session has ended. Log in again." });
        } else {
          setNotice({ tone: "error", text: "The Proof of Payment could not be uploaded. Try again." });
        }
      }
    });
  }

  return (
    <section aria-label="Upload Proof of Payment" className="space-y-3 card p-4 sm:p-5">
      <h3 className="text-lg font-bold text-primary">Proof of Payment</h3>
      <p>
        Status: <StatusChip tone={statusTone(current.status)}>{statusLabel(current.status)}</StatusChip>
      </p>
      {notice && <FormMessage tone={notice.tone}>{notice.text}</FormMessage>}

      {!confirmed && canUpload && (
        <>
          <p>The Farmer's balance changes only after the Proof of Payment is uploaded.</p>
          <ProofUpload
            legend="Proof of Payment file (PDF, JPEG or PNG)"
            disabled={!online || submitting}
            error={fileError}
            onChange={(chosen) => {
              setFile(chosen);
              setConfirming(false);
              if (chosen) setFileError(null);
            }}
          />
          {confirming ? (
            <div role="group" aria-label="Confirm upload" className="space-y-2 rounded-md bg-accent-tint p-3">
              <p>
                This will confirm the payment and reduce the Farmer's balance. It cannot be changed afterwards.
                Continue?
              </p>
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                <button
                  type="button"
                  className="btn btn-primary w-full sm:w-auto"
                  disabled={submitting || !online}
                  onClick={() => void handleUpload()}
                >
                  {submitting ? "Uploading…" : "Yes, confirm"}
                </button>
                <button type="button" className="btn btn-secondary w-full sm:w-auto" disabled={submitting} onClick={() => setConfirming(false)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn btn-primary w-full sm:w-auto" disabled={!online} onClick={handleAsk}>
              Upload and confirm
            </button>
          )}
        </>
      )}

      {!confirmed && needsCheck && (
        <button type="button" className="btn btn-secondary w-full sm:w-auto" disabled={!online || submitting} onClick={() => void handleCheckStatus()}>
          Check status
        </button>
      )}
      {!confirmed && !canUpload && !needsCheck && (
        <>
          <p>This Disbursement does not need a Proof of Payment right now.</p>
          <button type="button" className="btn btn-secondary w-full sm:w-auto" disabled={!online || submitting} onClick={() => void handleCheckStatus()}>
            Check status
          </button>
        </>
      )}
    </section>
  );
}
