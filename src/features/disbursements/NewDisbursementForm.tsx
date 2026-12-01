import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { describeApiError, isApiError } from "../../api/errors";
import { createDisbursement, getFarmerBalance } from "../../api/disbursementsApi";
import { getFarmer } from "../../api/farmersApi";
import type { Disbursement, DisbursementMethod, FrequencyContext } from "../../api/types";
import FormMessage from "../../components/form/FormMessage";
import RadioGroupField from "../../components/form/RadioGroupField";
import TextField from "../../components/form/TextField";
import { collect, useFormErrors } from "../../hooks/useFormErrors";
import { useOnlineStatus } from "../../hooks/useOnlineStatus";
import { useSubmitGuard } from "../../hooks/useSubmitGuard";
import FarmerCombobox from "../farmers/FarmerCombobox";
import type { SelectedFarmer } from "../farmers/selectedFarmer";
import type { useFarmerLookup } from "../farmers/useFarmerLookup";
import { useIntentKey } from "../shared/intentKey";
import { useCenterCadence } from "./useCenterCadence";
import { classifyWriteError } from "../shared/writeOutcome";
import {
  todayLocalIsoDate,
  toDisbursementRequest,
  validateAmount,
  validateDate,
  validateFarmerChoice,
  validateFrequency,
  validateMethod,
} from "./disbursementValidation";

// A 400 means "bank not eligible" or "invalid request" (incl. a cadence mismatch); never read the message.
async function explainRefusal(
  farmerId: string,
  method: DisbursementMethod,
  sent: FrequencyContext,
  reloadCadence: () => Promise<FrequencyContext | null>,
): Promise<"bank" | "cadence" | "other"> {
  try {
    if (method === "BANK") {
      const detail = await getFarmer(farmerId);
      if (!detail.bankDisbursementEligible) return "bank";
    }
    const current = await reloadCadence();
    return current && current !== sent ? "cadence" : "other";
  } catch {
    return "other";
  }
}

type Field = "farmer" | "method" | "amount" | "date" | "frequency";
const FIELD_ORDER: readonly Field[] = ["farmer", "method", "amount", "date", "frequency"];

type Eligibility = "idle" | "loading" | "eligible" | "not-eligible" | "failed";
type Balance = { state: "idle" | "loading" | "unavailable" } | { state: "ready"; text: string };

interface Props {
  lookup: ReturnType<typeof useFarmerLookup>;
  /** 201 (or an idempotent replay): the new INITIATED record. */
  onCreated: (record: Disbursement) => void;
  /** Unknown outcome: the parent reloads the list filtered to this Farmer. */
  onUnknownOutcome: (farmerId: string) => void;
  onCancel: () => void;
}

// Admin only (REQ-FUNC-DISB.1, .2). Records a payment ALREADY made: LactoLedger never moves money
// (Invariant 10). The balance is displayed as received and never compared or computed with.
export default function NewDisbursementForm({ lookup, onCreated, onUnknownOutcome, onCancel }: Props) {
  const online = useOnlineStatus();
  const { submitting, run } = useSubmitGuard();
  const intent = useIntentKey();
  const form = useFormErrors<Field>(FIELD_ORDER);

  const [farmer, setFarmer] = useState<SelectedFarmer | null>(null);
  const [eligibility, setEligibility] = useState<Eligibility>("idle");
  const [balance, setBalance] = useState<Balance>({ state: "idle" });
  const [method, setMethod] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(() => todayLocalIsoDate(new Date()));
  const { cadence, reload, retry } = useCenterCadence();
  const frequency = cadence.state === "ready" ? cadence.value : null;
  const [formError, setFormError] = useState<string | null>(null);

  const farmerRef = useRef<HTMLInputElement | null>(null);
  const lookups = useRef<AbortController | null>(null);
  const setFarmerElement = form.ref("farmer");
  useEffect(() => {
    setFarmerElement(farmerRef.current);
  }, [setFarmerElement]);
  useEffect(() => () => lookups.current?.abort(), []);

  function loadFarmerFacts(selected: SelectedFarmer) {
    lookups.current?.abort();
    const controller = new AbortController();
    lookups.current = controller;
    setEligibility("loading");
    setBalance({ state: "loading" });
    getFarmer(selected.farmerId, controller.signal)
      .then((detail) => {
        if (!controller.signal.aborted) {
          setEligibility(detail.bankDisbursementEligible ? "eligible" : "not-eligible");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setEligibility("failed");
      });
    getFarmerBalance(selected.farmerId, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setBalance({ state: "ready", text: String(result.balance) });
      })
      .catch(() => {
        // 404, 403 or a network error: the balance is display-only, so carry on.
        if (!controller.signal.aborted) setBalance({ state: "unavailable" });
      });
  }

  function handleSelect(selected: SelectedFarmer) {
    setFarmer(selected);
    setMethod(null); // the new Farmer may not be bank-eligible
    setFormError(null);
    form.setError("farmer", null);
    loadFarmerFacts(selected);
  }

  function handleClear() {
    lookups.current?.abort();
    setFarmer(null);
    setEligibility("idle");
    setBalance({ state: "idle" });
    setMethod(null);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const ok = form.check(
      collect<Field>([
        ["farmer", validateFarmerChoice(farmer?.farmerId ?? null)],
        ["method", validateMethod(method)],
        ["amount", validateAmount(amount)],
        ["date", validateDate(date)],
        ["frequency", validateFrequency(frequency)],
      ]),
    );
    if (!ok || !farmer || !method || !frequency) return;
    const sentFrequency = frequency;

    const selected = farmer;
    const request = toDisbursementRequest({
      farmerId: selected.farmerId,
      method: method as DisbursementMethod,
      amount,
      date,
      frequencyContext: sentFrequency,
    });

    await run(async () => {
      // One key per intent: reused only for an unchanged retry after an unknown outcome.
      const key = intent.acquire(JSON.stringify(request));
      try {
        const record = await createDisbursement(request, key);
        intent.release();
        onCreated(record);
      } catch (caught) {
        const outcome = classifyWriteError(caught);
        const status = isApiError(caught) ? caught.status : undefined;
        if (outcome === "unknown") {
          // Keep the key and every value: the server may have saved it.
          setFormError("We could not confirm that this was saved. Check the list before trying again.");
          onUnknownOutcome(selected.farmerId);
          return;
        }
        intent.release(); // a definitive answer: the next attempt is a new intent
        if (outcome === "unauthorized") setFormError("Your session has ended. Log in again.");
        else if (status === 400) {
          const refusal = await explainRefusal(selected.farmerId, request.method, request.frequencyContext, reload);
          if (refusal === "bank") {
            setEligibility("not-eligible");
            setMethod(null);
            form.setError("method", "This Farmer cannot be paid by bank yet");
          } else if (refusal === "cadence") {
            setFormError("The payment frequency of this Collection Center has changed. Check it and save again.");
          } else setFormError("Not saved. Check your entries and try again. Your entries are kept.");
        } else if (status === 409) form.setError("amount", describeApiError(caught));
        else if (status === 403) {
          setFormError("Only a Collection Center Admin can record a Disbursement for a Farmer of this Collection Center.");
        } else if (status === 404) {
          setFormError("This Farmer was not found. Refresh the Farmer list and try again.");
        } else setFormError("Not saved. Try again. Your entries are kept.");
      }
    });
  }

  const optionsReady = eligibility === "eligible" || eligibility === "not-eligible" || eligibility === "failed";
  const bankNote =
    eligibility === "not-eligible" && farmer ? (
      <>
        Add bank details first.{" "}
        <Link to={`/farmers?farmer=${encodeURIComponent(farmer.farmerId)}`} className="underline">
          Open this Farmer
        </Link>
      </>
    ) : eligibility === "failed" ? (
      "We could not check this Farmer's bank details, so Bank is not available now. Cash is still possible."
    ) : undefined;

  // The card styling lives on the form: on a fieldset the legend sits on the border and leaves a gap.
  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      noValidate
      aria-labelledby="new-disbursement-heading"
      className="max-w-3xl card p-4 sm:p-5"
    >
      <fieldset disabled={!online} className="min-w-0 space-y-4">
        <legend id="new-disbursement-heading" className="mb-4 text-lg font-bold text-secondary">
          New Disbursement
        </legend>
        <p>Record a payment you have already made. LactoLedger does not send money.</p>

        <FarmerCombobox
          farmers={lookup.farmers}
          status={lookup.status}
          lastRefreshedAt={lookup.lastRefreshedAt}
          onRefresh={() => void lookup.refresh()}
          value={farmer}
          onSelect={handleSelect}
          onClear={handleClear}
          error={form.errors.farmer ?? null}
          onBlur={() => form.setError("farmer", validateFarmerChoice(farmer?.farmerId ?? null))}
          inputRef={farmerRef}
        />
        {farmer && (
          <p aria-live="polite" className="text-secondary">
            {balance.state === "loading" && "Checking the balance…"}
            {balance.state === "ready" && `Current balance: ${balance.text}`}
            {balance.state === "unavailable" && "Balance not available"}
          </p>
        )}

        <RadioGroupField
          legend="How was the Farmer paid?"
          value={method}
          hint={!farmer ? "Choose a Farmer first." : eligibility === "loading" ? "Checking payment options…" : undefined}
          disabled={!optionsReady}
          options={[
            { value: "BANK", label: "Bank", disabled: eligibility !== "eligible", note: bankNote },
            { value: "CASH", label: "Cash" },
          ]}
          onChange={(value) => {
            setMethod(value);
            form.onChange("method", validateMethod(value));
          }}
          error={form.errors.method ?? null}
          firstInputRef={form.ref("method")}
        />

        <TextField
          label="Amount"
          inputMode="decimal"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={amount}
          onChange={(value) => {
            setAmount(value);
            form.onChange("amount", validateAmount(value));
          }}
          onBlur={() => form.setError("amount", validateAmount(amount))}
          error={form.errors.amount ?? null}
          inputRef={form.ref("amount")}
        />

        <TextField
          label="Date of payment"
          type="date"
          value={date}
          onChange={(value) => {
            setDate(value);
            form.onChange("date", validateDate(value));
          }}
          onBlur={() => form.setError("date", validateDate(date))}
          error={form.errors.date ?? null}
          inputRef={form.ref("date")}
        />

        <RadioGroupField
          legend="Payment frequency"
          hint={
            cadence.state === "ready"
              ? "How often this Collection Center pays Farmers"
              : cadence.state === "loading"
                ? "Checking the payment frequency…"
                : undefined
          }
          value={frequency}
          disabled
          options={[
            { value: "WEEKLY", label: "Weekly" },
            { value: "MONTHLY", label: "Monthly" },
          ]}
          onChange={() => undefined}
          error={form.errors.frequency ?? null}
          firstInputRef={form.ref("frequency")}
        />
        {cadence.state === "failed" && (
          <div className="space-y-2">
            <FormMessage>Could not load the payment frequency.</FormMessage>
            <button type="button" className="btn btn-secondary" onClick={() => void retry()}>
              Try again
            </button>
          </div>
        )}

        <FormMessage>{formError}</FormMessage>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <button type="submit" className="btn btn-primary w-full sm:w-auto" disabled={submitting}>
            {submitting ? "Saving…" : "Record Disbursement"}
          </button>
          <button type="button" className="btn btn-secondary w-full sm:w-auto" disabled={submitting} onClick={onCancel}>
            Cancel
          </button>
        </div>
      </fieldset>
    </form>
  );
}
