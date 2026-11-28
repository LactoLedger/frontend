import { useState } from "react";
import type { FormEvent } from "react";
import { isApiError } from "../../../api/errors";
import { putBankDetails } from "../../../api/farmersApi";
import type { BankDetailsResult, FarmerDetail } from "../../../api/types";
import FormMessage from "../../../components/form/FormMessage";
import TextField from "../../../components/form/TextField";
import { collect, useFormErrors } from "../../../hooks/useFormErrors";
import { useOnlineStatus } from "../../../hooks/useOnlineStatus";
import { useSubmitGuard } from "../../../hooks/useSubmitGuard";
import { describeWriteError } from "./labels";
import { validateAccountHolderName, validateAccountNumber, validateBankName } from "./bankValidation";

const FIELDS = ["bankName", "accountNumber", "holder"] as const;

interface Props {
  farmer: FarmerDetail;
  onUpdated: (patch: Partial<FarmerDetail>) => void;
  onNotFound: () => void;
}

// REQ-FUNC-FARMCC.3: only for an EXISTING registered Farmer, never inside the registration form.
// PDPA: the account number is never logged, stored, put in the URL or kept after the attempt ends,
// and the server never returns it (only the masked value).
export default function BankDetailsForm({ farmer, onUpdated, onNotFound }: Props) {
  const online = useOnlineStatus();
  const { submitting, run } = useSubmitGuard();
  const form = useFormErrors(FIELDS);
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [holder, setHolder] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState<BankDetailsResult | null>(null);

  const replacing = Boolean(farmer.bankName) || saved !== null;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const ok = form.check(
      collect([
        ["bankName", validateBankName(bankName)],
        ["accountNumber", validateAccountNumber(accountNumber)],
        ["holder", validateAccountHolderName(holder)],
      ]),
    );
    if (!ok) return;

    await run(async () => {
      try {
        const result = await putBankDetails(farmer.farmerId, {
          bankName: bankName.trim(),
          accountNumber: accountNumber.trim(),
          accountHolderName: holder.trim(),
        });
        setSaved(result);
        setBankName("");
        setHolder("");
        form.reset();
        onUpdated({
          bankName: result.bankName,
          accountHolderName: result.accountHolderName,
          bankDisbursementEligible: result.bankDisbursementEligible,
        });
      } catch (caught) {
        setSaved(null);
        if (isApiError(caught) && caught.status === 404) onNotFound();
        setFormError(describeWriteError(caught));
      } finally {
        setAccountNumber(""); // the account number never outlives the attempt
      }
    });
  }

  return (
    <section aria-labelledby="bank-heading" className="max-w-3xl space-y-3">
      <h3 id="bank-heading" className="font-bold">
        {replacing ? "Replace bank details" : "Add bank details"}
      </h3>
      <p className="text-sm text-secondary">
        For safety the saved account number is never shown. To replace the details, enter all three again.
      </p>
      <form noValidate onSubmit={(event) => void handleSubmit(event)} className="space-y-3">
        <TextField
          label="Bank name"
          value={bankName}
          onChange={(value) => {
            setBankName(value);
            form.onChange("bankName", validateBankName(value));
          }}
          onBlur={() => form.setError("bankName", validateBankName(bankName))}
          error={form.errors.bankName}
          inputRef={form.ref("bankName")}
          autoComplete="off"
        />
        <TextField
          label="Account number"
          value={accountNumber}
          onChange={(value) => {
            setAccountNumber(value);
            form.onChange("accountNumber", validateAccountNumber(value));
          }}
          onBlur={() => form.setError("accountNumber", validateAccountNumber(accountNumber))}
          error={form.errors.accountNumber}
          inputRef={form.ref("accountNumber")}
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="none"
        />
        <TextField
          label="Account holder's name"
          value={holder}
          onChange={(value) => {
            setHolder(value);
            form.onChange("holder", validateAccountHolderName(value));
          }}
          onBlur={() => form.setError("holder", validateAccountHolderName(holder))}
          error={form.errors.holder}
          inputRef={form.ref("holder")}
          autoComplete="off"
        />
        <FormMessage>{formError}</FormMessage>
        <button type="submit" className="btn btn-primary w-full sm:w-auto" disabled={submitting || !online}>
          {submitting ? "Saving…" : replacing ? "Replace bank details" : "Add bank details"}
        </button>
      </form>
      {saved && (
        <FormMessage tone="success">
          Bank details saved. Account number: {saved.maskedAccountNumber}. Bank: {saved.bankName}. Account holder:{" "}
          {saved.accountHolderName}.{" "}
          {saved.bankDisbursementEligible ? "This Farmer can now be paid by bank." : ""}
        </FormMessage>
      )}
    </section>
  );
}
