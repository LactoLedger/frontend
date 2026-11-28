import { useState } from "react";
import { recordConsent } from "../../../api/farmersApi";
import type { FarmerRecord } from "../../../api/types";
import FormMessage from "../../../components/form/FormMessage";
import { useSubmitGuard } from "../../../hooks/useSubmitGuard";
import { useOnlineStatus } from "../../../hooks/useOnlineStatus";
import { describeWriteError, formatTime } from "./labels";

interface ConsentPanelProps {
  farmerId: string;
  mobileNumber: string;
  onConsented: (record: FarmerRecord) => void;
}

// REQ-FUNC-FARMCC.2: registration is not complete until the signed paper consent is logged.
// The time comes ONLY from the server (REQ-FUNC-PDPA.2): nothing time-like is ever sent.
export default function ConsentPanel({ farmerId, mobileNumber, onConsented }: ConsentPanelProps) {
  const online = useOnlineStatus();
  const { submitting, run } = useSubmitGuard();
  const [signed, setSigned] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<FarmerRecord | null>(null);

  if (done) {
    return (
      <FormMessage tone="success">
        Consent recorded for {mobileNumber}.
        {done.consentTimestamp ? ` Recorded by the system at ${formatTime(done.consentTimestamp)}.` : ""}
      </FormMessage>
    );
  }

  async function handleRecord() {
    setError(null);
    await run(async () => {
      try {
        const record = await recordConsent(farmerId); // a repeat call returns the original: success
        setDone(record);
        onConsented(record);
      } catch (caught) {
        setError(describeWriteError(caught));
      }
    });
  }

  return (
    <section
      aria-labelledby={`consent-${farmerId}`}
      className="max-w-3xl space-y-3 rounded-md border border-border bg-accent-tint p-4"
    >
      <h3 id={`consent-${farmerId}`} className="font-bold">
        Registration is not complete: record the signed paper consent
      </h3>
      <label className="flex min-h-[44px] items-center gap-3">
        <input
          type="checkbox"
          className="h-5 w-5"
          checked={signed}
          onChange={(event) => setSigned(event.target.checked)}
        />
        The Farmer has signed the paper consent form at this Collection Center
      </label>
      <FormMessage>{error}</FormMessage>
      <button
        type="button"
        className="btn btn-primary w-full sm:w-auto"
        disabled={!signed || submitting || !online}
        onClick={() => void handleRecord()}
      >
        {submitting ? "Recording…" : "Record consent"}
      </button>
    </section>
  );
}
