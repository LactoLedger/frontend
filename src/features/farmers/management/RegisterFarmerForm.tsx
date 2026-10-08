import { useState } from "react";
import type { FormEvent } from "react";
import { isApiError } from "../../../api/errors";
import { registerFarmer } from "../../../api/farmersApi";
import type { FarmerRecord, PhoneType } from "../../../api/types";
import FormMessage from "../../../components/form/FormMessage";
import RadioGroupField from "../../../components/form/RadioGroupField";
import TextAreaField from "../../../components/form/TextAreaField";
import TextField from "../../../components/form/TextField";
import { collect, useFormErrors } from "../../../hooks/useFormErrors";
import { useOnlineStatus } from "../../../hooks/useOnlineStatus";
import { useSubmitGuard } from "../../../hooks/useSubmitGuard";
import ConsentPanel from "./ConsentPanel";
import { validateContactDetails, validateMobileNumber, validatePhoneType, CONTACT_MAX, MOBILE_MAX } from "./farmerValidation";
import { describeWriteError, PHONE_TYPE_OPTIONS } from "./labels";

const FIELDS = ["mobile", "phoneType", "contact"] as const;

interface RegisterFarmerFormProps {
  /** Called after registration and after consent (the page updates the Farmer cache and the list). */
  onChanged: (record: FarmerRecord) => void;
}

// REQ-FUNC-FARMCC.1: registers a Farmer. Online only. Bank details are NOT collected here (FARMCC.3).
export default function RegisterFarmerForm({ onChanged }: RegisterFarmerFormProps) {
  const online = useOnlineStatus();
  const { submitting, run } = useSubmitGuard();
  const form = useFormErrors(FIELDS);
  const [mobile, setMobile] = useState("");
  const [phoneType, setPhoneType] = useState<string | null>(null);
  const [contact, setContact] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [registered, setRegistered] = useState<FarmerRecord | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const ok = form.check(
      collect([
        ["mobile", validateMobileNumber(mobile)],
        ["phoneType", validatePhoneType(phoneType)],
        ["contact", validateContactDetails(contact)],
      ]),
    );
    if (!ok || !phoneType) return;

    await run(async () => {
      try {
        const record = await registerFarmer({
          mobileNumber: mobile.trim(),
          phoneType: phoneType as PhoneType,
          contactDetails: contact.trim(),
        });
        setMobile("");
        setPhoneType(null);
        setContact("");
        form.reset();
        setRegistered(record);
        onChanged(record);
      } catch (caught) {
        if (isApiError(caught) && caught.status === 409) {
          // Do not say where the number is registered (here or at another Collection Center).
          form.setError("mobile", "This mobile number is already registered.");
          return;
        }
        if (isApiError(caught) && caught.status === 400) {
          setFormError("The registration was not accepted. Check the mobile number and the other details.");
          return;
        }
        setFormError(describeWriteError(caught));
      }
    });
  }

  return (
    <section aria-labelledby="register-heading" className="space-y-3">
      <h2 id="register-heading" className="text-xl font-bold text-primary">
        Register New Farmer
      </h2>
      <form noValidate onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
        <TextField
          label="Mobile number"
          value={mobile}
          onChange={(value) => {
            setMobile(value);
            form.onChange("mobile", validateMobileNumber(value));
          }}
          onBlur={() => form.setError("mobile", validateMobileNumber(mobile))}
          error={form.errors.mobile}
          inputRef={form.ref("mobile")}
          type="tel"
          inputMode="tel"
          autoComplete="off"
          maxLength={MOBILE_MAX + 10}
        />
        <RadioGroupField
          legend="Phone type"
          value={phoneType}
          options={PHONE_TYPE_OPTIONS}
          onChange={(value) => {
            setPhoneType(value);
            form.onChange("phoneType", validatePhoneType(value));
          }}
          error={form.errors.phoneType}
          firstInputRef={form.ref("phoneType")}
        />
        <TextAreaField
          label="Contact details (optional)"
          value={contact}
          onChange={(value) => {
            setContact(value);
            form.onChange("contact", validateContactDetails(value));
          }}
          onBlur={() => form.setError("contact", validateContactDetails(contact))}
          error={form.errors.contact}
          inputRef={form.ref("contact")}
          maxCharacters={CONTACT_MAX}
        />
        <FormMessage>{formError}</FormMessage>
        {!online && <p className="text-sm text-secondary">Registering a Farmer needs a connection.</p>}
        <button type="submit" className="btn btn-primary w-full md:w-auto" disabled={submitting || !online}>
          {submitting ? "Registering…" : "Register Farmer"}
        </button>
      </form>

      {registered && (
        <div className="space-y-3 rounded-md border border-border bg-white p-4" role="region" aria-label="New Farmer">
          <p className="font-medium">Farmer {registered.mobileNumber} was registered.</p>
          {!registered.registrationComplete && (
            <ConsentPanel
              farmerId={registered.farmerId}
              mobileNumber={registered.mobileNumber}
              onConsented={onChanged}
            />
          )}
        </div>
      )}
    </section>
  );
}
