import { useState } from "react";
import type { FormEvent } from "react";
import { createCollectionCenter } from "../../api/centersApi";
import { isApiError } from "../../api/errors";
import type { CollectionCenter } from "../../api/types";
import FormMessage from "../../components/form/FormMessage";
import TextField from "../../components/form/TextField";
import { collect, useFormErrors } from "../../hooks/useFormErrors";
import { useOnlineStatus } from "../../hooks/useOnlineStatus";
import { useSubmitGuard } from "../../hooks/useSubmitGuard";
import { validateCenterName, validateCenterRegion } from "./centerValidation";
import { CENTER_CREATED_NOTICE } from "./centerMessages";

const FIELDS = ["name", "region"] as const;

export default function CreateCenterForm() {
  const online = useOnlineStatus();
  const { submitting, run } = useSubmitGuard();
  const form = useFormErrors(FIELDS);
  const [name, setName] = useState("");
  const [region, setRegion] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [created, setCreated] = useState<CollectionCenter | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    setCreated(null);
    const ok = form.check(
      collect([
        ["name", validateCenterName(name)],
        ["region", validateCenterRegion(region)],
      ]),
    );
    if (!ok) return;

    await run(async () => {
      try {
        const center = await createCollectionCenter({ name: name.trim(), region: region.trim() });
        setCreated(center);
        setName("");
        setRegion("");
        form.reset();
      } catch (caught) {
        const status = isApiError(caught) ? caught.status : undefined;
        if (status === 400) setFormError("The Collection Center was not accepted. Check the name and region.");
        else if (status === 403) setFormError("Only a Collection Center Admin can register a Collection Center.");
        else if (isApiError(caught) && caught.kind === "network") {
          setFormError("Cannot reach the server. Check your connection and try again.");
        } else setFormError("The Collection Center could not be registered. Try again later.");
      }
    });
  }

  return (
    <section aria-labelledby="create-center-heading" className="space-y-3 card p-4 sm:p-5">
      <h3 id="create-center-heading" className="text-lg font-bold">
        Register a Collection Center
      </h3>
      <form noValidate onSubmit={(event) => void handleSubmit(event)} className="max-w-3xl space-y-3">
        <TextField
          label="Name"
          value={name}
          onChange={(value) => {
            setName(value);
            form.onChange("name", validateCenterName(value));
          }}
          onBlur={() => form.setError("name", validateCenterName(name))}
          error={form.errors.name}
          inputRef={form.ref("name")}
          autoComplete="off"
        />
        <TextField
          label="Region"
          value={region}
          onChange={(value) => {
            setRegion(value);
            form.onChange("region", validateCenterRegion(value));
          }}
          onBlur={() => form.setError("region", validateCenterRegion(region))}
          error={form.errors.region}
          inputRef={form.ref("region")}
          autoComplete="off"
        />
        <FormMessage>{formError}</FormMessage>
        <button type="submit" className="btn btn-primary w-full sm:w-auto" disabled={submitting || !online}>
          {submitting ? "Registering…" : "Register Collection Center"}
        </button>
      </form>
      {created && (
        <div role="status" className="max-w-3xl space-y-1 break-words rounded-md bg-success-tint p-3">
          <p className="font-medium">
            Created: {created.name}, {created.region}
          </p>
          <p>{CENTER_CREATED_NOTICE}</p>
        </div>
      )}
    </section>
  );
}
