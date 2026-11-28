import { useState } from "react";
import { isApiError } from "../../api/errors";
import { replyToInquiry } from "../../api/inquiriesApi";
import type { Inquiry } from "../../api/types";
import FormMessage from "../../components/form/FormMessage";
import TextAreaField from "../../components/form/TextAreaField";
import { useOnlineStatus } from "../../hooks/useOnlineStatus";
import { useSubmitGuard } from "../../hooks/useSubmitGuard";
import { classifyWriteError } from "../shared/writeOutcome";
import { validateReply } from "./inquiryValidation";

interface Props {
  inquiryId: string;
  onReplied: (updated: Inquiry) => void;
  /** The reply may or may not have been saved: the parent reloads the Inquiry list. */
  onUnknownOutcome: () => void;
}

// Admin only, Open Inquiries only (REQ-FUNC-PORTAL.8). Two-step send; the typed reply is kept on any failure.
export default function ReplyComposer({ inquiryId, onReplied, onUnknownOutcome }: Props) {
  const online = useOnlineStatus();
  const { submitting, run } = useSubmitGuard();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  function handleAsk() {
    setFormError(null);
    const problem = validateReply(text);
    setError(problem);
    if (!problem) setConfirming(true);
  }

  async function handleSend() {
    await run(async () => {
      try {
        const updated = await replyToInquiry(inquiryId, text);
        onReplied(updated);
      } catch (caught) {
        setConfirming(false); // the typed reply stays in the box
        const status = isApiError(caught) ? caught.status : undefined;
        // The reply endpoint is NOT idempotent: after an unknown outcome the Admin must check the
        // Inquiry (reloaded below) before sending again, or the Farmer could get two SMS messages.
        if (classifyWriteError(caught) === "unknown") {
          setFormError(
            "We could not confirm that the reply was sent. Check this Inquiry before sending again.",
          );
          onUnknownOutcome();
        } else if (status === 400) setError("Write a reply first.");
        else if (status === 403) {
          setFormError("Only a Collection Center Admin of this Inquiry's Collection Center can reply.");
        } else if (status === 404) setFormError("This Inquiry was not found.");
        else setFormError("The reply could not be saved. Your reply is kept. Try again later.");
      }
    });
  }

  return (
    <div className="max-w-3xl space-y-2">
      <TextAreaField
        label="Your reply"
        value={text}
        onChange={(value) => {
          setText(value);
          if (error) setError(validateReply(value));
          setConfirming(false);
        }}
        error={error}
        hint="This reply is sent to the Farmer by SMS, whatever phone they use."
        disabled={!online}
      />
      <FormMessage>{formError}</FormMessage>
      {confirming ? (
        <div role="group" aria-label="Confirm reply" className="space-y-2 rounded-md bg-accent-tint p-3">
          <p>Send this reply by SMS? It cannot be edited afterwards.</p>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <button type="button" className="btn btn-primary w-full sm:w-auto" disabled={submitting || !online} onClick={() => void handleSend()}>
              {submitting ? "Sending…" : "Yes, send"}
            </button>
            <button type="button" className="btn btn-secondary w-full sm:w-auto" disabled={submitting} onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn btn-primary w-full sm:w-auto" disabled={!online} onClick={handleAsk}>
          Send reply
        </button>
      )}
    </div>
  );
}
