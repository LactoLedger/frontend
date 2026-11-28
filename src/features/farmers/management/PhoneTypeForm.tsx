import { useState } from "react";
import { updatePhoneType } from "../../../api/farmersApi";
import { isApiError } from "../../../api/errors";
import type { FarmerDetail, PhoneType } from "../../../api/types";
import FormMessage from "../../../components/form/FormMessage";
import SelectField from "../../../components/form/SelectField";
import { useOnlineStatus } from "../../../hooks/useOnlineStatus";
import { useSubmitGuard } from "../../../hooks/useSubmitGuard";
import { describeWriteError, PHONE_TYPE_OPTIONS } from "./labels";

interface Props {
  farmer: FarmerDetail;
  onUpdated: (patch: Partial<FarmerDetail>) => void;
  onNotFound: () => void;
}

// REQ-FUNC-FARMCC.4: decides Farmer Portal eligibility only, never SMS Receipt eligibility.
export default function PhoneTypeForm({ farmer, onUpdated, onNotFound }: Props) {
  const online = useOnlineStatus();
  const { submitting, run } = useSubmitGuard();
  const [value, setValue] = useState(farmer.phoneType);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  async function handleSave() {
    setMessage(null);
    await run(async () => {
      try {
        const result = await updatePhoneType(farmer.farmerId, value as PhoneType);
        onUpdated({ phoneType: result.phoneType, farmerPortalEligible: result.farmerPortalEligible });
        setMessage({ tone: "success", text: "Phone type saved." });
      } catch (caught) {
        if (isApiError(caught) && caught.status === 404) onNotFound();
        setMessage({ tone: "error", text: describeWriteError(caught) });
      }
    });
  }

  return (
    <section aria-labelledby="phone-type-heading" className="max-w-3xl space-y-2">
      <h3 id="phone-type-heading" className="font-bold">
        Change phone type
      </h3>
      <SelectField
        label="Phone type"
        value={value}
        options={PHONE_TYPE_OPTIONS}
        onChange={setValue}
        hint="Smartphone Farmers can use the Farmer Portal. SMS Receipts are sent to every Farmer either way."
      />
      <FormMessage tone={message?.tone}>{message?.text}</FormMessage>
      <button
        type="button"
        className="btn btn-primary w-full sm:w-auto"
        disabled={submitting || !online}
        onClick={() => void handleSave()}
      >
        {submitting ? "Saving…" : "Save phone type"}
      </button>
    </section>
  );
}
