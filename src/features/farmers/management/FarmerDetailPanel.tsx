import { useCallback, useEffect, useState } from "react";
import { describeApiError, isApiError } from "../../../api/errors";
import { getFarmer } from "../../../api/farmersApi";
import type { FarmerDetail, FarmerRecord } from "../../../api/types";
import FormMessage from "../../../components/form/FormMessage";
import StatusChip from "../../../components/form/StatusChip";
import BankDetailsForm from "./BankDetailsForm";
import ConsentPanel from "./ConsentPanel";
import ContactDetailsForm from "./ContactDetailsForm";
import { formatTime, phoneTypeLabel } from "./labels";
import PhoneTypeForm from "./PhoneTypeForm";

interface Props {
  farmerId: string;
  /** Clears `?farmer=` and returns to the list. */
  onClose: () => void;
  /** After any successful write: the page updates the Farmer cache and reloads the list. */
  onChanged: (record: FarmerRecord) => void;
}

type Loaded =
  | { id: string; detail: FarmerDetail }
  | { id: string; error: string; notFound: boolean };

// Detail for `?farmer=<id>`. Never shows an account number of any kind: none is returned.
export default function FarmerDetailPanel({ farmerId, onClose, onChanged }: Props) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [retry, setRetry] = useState(0);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getFarmer(farmerId, controller.signal)
      .then((detail) => {
        if (!controller.signal.aborted) setLoaded({ id: farmerId, detail });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoaded({
          id: farmerId,
          error: describeApiError(error),
          notFound: isApiError(error) && error.status === 404,
        });
      });
    return () => controller.abort();
  }, [farmerId, retry]);

  const patch = useCallback(
    (changes: Partial<FarmerDetail>) => {
      setLoaded((current) =>
        current && "detail" in current
          ? { ...current, detail: { ...current.detail, ...changes } }
          : current,
      );
      onChanged({
        farmerId,
        mobileNumber:
          loaded && "detail" in loaded ? loaded.detail.mobileNumber : "",
        registrationComplete:
          changes.registrationComplete ??
          (loaded && "detail" in loaded ? loaded.detail.registrationComplete : false),
      });
    },
    [farmerId, loaded, onChanged],
  );

  const current = loaded && loaded.id === farmerId ? loaded : null;
  const notFound = missing || (current !== null && "notFound" in current && current.notFound);

  if (!current) return <p role="status">Loading Farmer…</p>;

  if (notFound) {
    return (
      <section aria-label="Farmer details" className="space-y-3">
        <FormMessage>This Farmer was not found.</FormMessage>
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Back to the list
        </button>
      </section>
    );
  }

  if ("error" in current) {
    return (
      <section aria-label="Farmer details" className="space-y-3">
        <FormMessage>Could not load this Farmer. {current.error}</FormMessage>
        <div className="flex gap-2">
          <button type="button" className="btn btn-secondary" onClick={() => setRetry((n) => n + 1)}>
            Try again
          </button>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Back to the list
          </button>
        </div>
      </section>
    );
  }

  const farmer = current.detail;
  const onConsented = (record: FarmerRecord) =>
    patch({
      registrationComplete: record.registrationComplete,
      consentSignatureCaptured: record.consentSignatureCaptured,
      consentTimestamp: record.consentTimestamp ?? null,
    });

  return (
    <section aria-labelledby="farmer-detail-heading" className="space-y-4 rounded-md border border-border bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="farmer-detail-heading" className="text-xl font-bold text-primary">
          Farmer {farmer.mobileNumber}
        </h2>
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Close
        </button>
      </div>

      <dl className="grid grid-cols-1 gap-x-4 gap-y-1 md:grid-cols-2">
        <dt className="font-medium">Phone type</dt>
        <dd>{phoneTypeLabel(farmer.phoneType)}</dd>
        <dt className="font-medium">Registration</dt>
        <dd>
          {farmer.registrationComplete ? (
            <StatusChip tone="success">Registration complete</StatusChip>
          ) : (
            <StatusChip tone="warning">Consent not recorded</StatusChip>
          )}
        </dd>
        {farmer.registrationComplete && (
          <>
            <dt className="font-medium">Consent</dt>
            <dd>
              {farmer.consentTimestamp
                ? `Recorded by the system at ${formatTime(farmer.consentTimestamp)}`
                : "Recorded"}
            </dd>
          </>
        )}
        <dt className="font-medium">Contact details</dt>
        <dd>{farmer.contactDetails || "None saved"}</dd>
        <dt className="font-medium">Bank</dt>
        <dd>
          {farmer.bankName
            ? `${farmer.bankName}, account holder ${farmer.accountHolderName ?? ""}`
            : "No bank details saved"}
        </dd>
        <dt className="font-medium">Payment</dt>
        <dd>{farmer.bankDisbursementEligible ? "Bank and cash" : "Cash only"}</dd>
        <dt className="font-medium">Farmer Portal</dt>
        <dd>{farmer.farmerPortalEligible ? "Can use the Farmer Portal" : "Cannot use the Farmer Portal yet"}</dd>
      </dl>

      {!farmer.registrationComplete && (
        <ConsentPanel
          farmerId={farmer.farmerId}
          mobileNumber={farmer.mobileNumber}
          onConsented={onConsented}
        />
      )}

      <div className="space-y-6">
        <PhoneTypeForm farmer={farmer} onUpdated={patch} onNotFound={() => setMissing(true)} />
        <ContactDetailsForm farmer={farmer} onUpdated={patch} onNotFound={() => setMissing(true)} />
        <BankDetailsForm farmer={farmer} onUpdated={patch} onNotFound={() => setMissing(true)} />
      </div>
    </section>
  );
}
