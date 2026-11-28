import { useState } from "react";
import { updateContactDetails } from "../../../api/farmersApi";
import { isApiError } from "../../../api/errors";
import type { FarmerDetail } from "../../../api/types";
import FormMessage from "../../../components/form/FormMessage";
import TextAreaField from "../../../components/form/TextAreaField";
import { useOnlineStatus } from "../../../hooks/useOnlineStatus";
import { useSubmitGuard } from "../../../hooks/useSubmitGuard";
import { CONTACT_MAX, validateContactDetails } from "./farmerValidation";
import { describeWriteError } from "./labels";

interface Props {
  farmer: FarmerDetail;
  onUpdated: (patch: Partial<FarmerDetail>) => void;
  onNotFound: () => void;
}

export default function ContactDetailsForm({ farmer, onUpdated, onNotFound }: Props) {
  const online = useOnlineStatus();
  const { submitting, run } = useSubmitGuard();
  const [value, setValue] = useState(farmer.contactDetails ?? "");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  async function handleSave() {
    setMessage(null);
    const problem = validateContactDetails(value);
    setError(problem);
    if (problem) return;
    await run(async () => {
      try {
        const updated = await updateContactDetails(farmer.farmerId, value.trim()); // blank clears
        onUpdated({ contactDetails: updated.contactDetails ?? null });
        setValue(updated.contactDetails ?? "");
        setMessage({ tone: "success", text: value.trim() === "" ? "Contact details removed." : "Contact details saved." });
      } catch (caught) {
        if (isApiError(caught) && caught.status === 404) onNotFound();
        setMessage({ tone: "error", text: describeWriteError(caught) });
      }
    });
  }

  return (
    <section aria-labelledby="contact-heading" className="max-w-3xl space-y-2">
      <h3 id="contact-heading" className="font-bold">
        Contact details
      </h3>
      <TextAreaField
        label="Contact details"
        hint="Leave empty to remove the contact details."
        value={value}
        onChange={(next) => {
          setValue(next);
          if (error) setError(validateContactDetails(next));
        }}
        error={error}
        maxCharacters={CONTACT_MAX}
      />
      <FormMessage tone={message?.tone}>{message?.text}</FormMessage>
      <button
        type="button"
        className="btn btn-primary w-full sm:w-auto"
        disabled={submitting || !online}
        onClick={() => void handleSave()}
      >
        {submitting ? "Saving…" : "Save contact details"}
      </button>
    </section>
  );
}
