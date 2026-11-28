import { useCallback, useEffect, useRef, useState } from "react";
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
  const sectionRef = useRef<HTMLElement>(null);
  const ready = loaded !== null && loaded.id === farmerId && "detail" in loaded;

  // The panel opens below a long list: once per selected Farmer, when its details have loaded, bring the panel into
  // view and move focus to it (as DisbursementDetail does). `ready` stays true after a save, so a save does not re-run this.
  useEffect(() => {
    if (!ready) return;
    sectionRef.current?.scrollIntoView?.({ block: "start" });
    sectionRef.current?.focus();
  }, [farmerId, ready]);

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
        <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={onClose}>
          Back to the list
        </button>
      </section>
    );
  }

  if ("error" in current) {
    return (
      <section aria-label="Farmer details" className="space-y-3">
        <FormMessage>Could not load this Farmer. {current.error}</FormMessage>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={() => setRetry((n) => n + 1)}>
            Try again
          </button>
          <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={onClose}>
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
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-labelledby="farmer-detail-heading"
      className="space-y-4 card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="farmer-detail-heading" className="min-w-0 break-words text-lg font-bold text-secondary">
          Farmer {farmer.mobileNumber}
        </h2>
        <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={onClose}>
          Close
        </button>
      </div>

      {/* Phones: label over value, with space between pairs. From sm: a narrow label column and a flexible value column. */}
      <dl className="grid grid-cols-1 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-x-4 sm:gap-y-2">
        <dt className="font-medium">Phone type</dt>
        <dd className="mb-3 min-w-0 break-words sm:mb-0">{phoneTypeLabel(farmer.phoneType)}</dd>
        <dt className="font-medium">Registration</dt>
        <dd className="mb-3 min-w-0 break-words sm:mb-0">
          {farmer.registrationComplete ? (
            <StatusChip tone="success">Registration complete</StatusChip>
          ) : (
            <StatusChip tone="warning">Consent not recorded</StatusChip>
          )}
        </dd>
        {farmer.registrationComplete && (
          <>
            <dt className="font-medium">Consent</dt>
            <dd className="mb-3 min-w-0 break-words sm:mb-0">
              {farmer.consentTimestamp
                ? `Recorded by the system at ${formatTime(farmer.consentTimestamp)}`
                : "Recorded"}
            </dd>
          </>
        )}
        <dt className="font-medium">Contact details</dt>
        <dd className="mb-3 min-w-0 break-words sm:mb-0">{farmer.contactDetails || "None saved"}</dd>
        <dt className="font-medium">Bank</dt>
        <dd className="mb-3 min-w-0 break-words sm:mb-0">
          {farmer.bankName
            ? `${farmer.bankName}, account holder ${farmer.accountHolderName ?? ""}`
            : "No bank details saved"}
        </dd>
        <dt className="font-medium">Payment</dt>
        <dd className="mb-3 min-w-0 break-words sm:mb-0">{farmer.bankDisbursementEligible ? "Bank and cash" : "Cash only"}</dd>
        <dt className="font-medium">Farmer Portal</dt>
        <dd className="mb-3 min-w-0 break-words sm:mb-0">{farmer.farmerPortalEligible ? "Can use the Farmer Portal" : "Cannot use the Farmer Portal yet"}</dd>
      </dl>

      {!farmer.registrationComplete && (
        <ConsentPanel
          farmerId={farmer.farmerId}
          mobileNumber={farmer.mobileNumber}
          onConsented={onConsented}
        />
      )}

      <div className="divide-y divide-border [&>section]:py-5 [&>section:first-child]:pt-0 [&>section:last-child]:pb-0">
        <PhoneTypeForm farmer={farmer} onUpdated={patch} onNotFound={() => setMissing(true)} />
        <ContactDetailsForm farmer={farmer} onUpdated={patch} onNotFound={() => setMissing(true)} />
        <BankDetailsForm farmer={farmer} onUpdated={patch} onNotFound={() => setMissing(true)} />
      </div>
    </section>
  );
}
