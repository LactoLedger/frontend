import { useState } from "react";
import type { FormEvent } from "react";
import { isApiError } from "../../api/errors";
import { createStaffAccount } from "../../api/centersApi";
import type { StaffAccountRole } from "../../api/types";
import FormMessage from "../../components/form/FormMessage";
import SelectField from "../../components/form/SelectField";
import TextField from "../../components/form/TextField";
import { collect, useFormErrors } from "../../hooks/useFormErrors";
import { useOnlineStatus } from "../../hooks/useOnlineStatus";
import { useSubmitGuard } from "../../hooks/useSubmitGuard";
import { validateStaffPassword, validateStaffRole, validateStaffUsername } from "./staffValidation";

const FIELDS = ["username", "password", "role"] as const;

const ROLE_OPTIONS = [
  { value: "STAFF", label: "Collection Center Staff" },
  { value: "ADMIN", label: "Collection Center Admin" },
];

interface Props {
  centerId: string;
  onCreated: () => void;
}

// Admin only (the backend still enforces). The password is never echoed, logged, or kept in
// state after the request ends.
export default function CreateStaffForm({ centerId, onCreated }: Props) {
  const online = useOnlineStatus();
  const { submitting, run } = useSubmitGuard();
  const form = useFormErrors(FIELDS);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    setCreated(null);
    const ok = form.check(
      collect([
        ["username", validateStaffUsername(username)],
        ["password", validateStaffPassword(password)],
        ["role", validateStaffRole(role || null)],
      ]),
    );
    if (!ok) return;

    await run(async () => {
      try {
        const account = await createStaffAccount(centerId, {
          username,
          password,
          role: role as StaffAccountRole,
        });
        setCreated(account.username);
        setUsername("");
        setRole("");
        form.reset();
        onCreated();
      } catch (caught) {
        const status = isApiError(caught) ? caught.status : undefined;
        if (status === 409) form.setError("username", "This username is already in use.");
        else if (status === 400) setFormError("The account was not accepted. Check the username and password.");
        else if (status === 404) setFormError("This Collection Center was not found.");
        else if (status === 403) setFormError("Only a Collection Center Admin can add accounts.");
        else if (isApiError(caught) && caught.kind === "network") {
          setFormError("Cannot reach the server. Check your connection and try again.");
        } else setFormError("The account could not be created. Try again later.");
      } finally {
        setPassword(""); // the password never outlives the request
        setShowPassword(false);
      }
    });
  }

  return (
    <section aria-labelledby="create-staff-heading" className="space-y-3 card p-4 sm:p-5">
      <h3 id="create-staff-heading" className="text-lg font-bold">
        Create Staff/Admin account
      </h3>
      <form noValidate onSubmit={(event) => void handleSubmit(event)} className="max-w-3xl space-y-3">
        <TextField
          label="Username"
          value={username}
          onChange={(value) => {
            setUsername(value);
            form.onChange("username", validateStaffUsername(value));
          }}
          onBlur={() => form.setError("username", validateStaffUsername(username))}
          error={form.errors.username}
          inputRef={form.ref("username")}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
        <TextField
          label="Password"
          hint="At least 8 characters."
          value={password}
          onChange={(value) => {
            setPassword(value);
            form.onChange("password", validateStaffPassword(value));
          }}
          onBlur={() => form.setError("password", validateStaffPassword(password))}
          error={form.errors.password}
          inputRef={form.ref("password")}
          type={showPassword ? "text" : "password"}
          autoComplete="new-password"
          autoCapitalize="none"
        />
        <label className="flex min-h-[44px] items-center gap-3">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={showPassword}
            onChange={(event) => setShowPassword(event.target.checked)}
          />
          Show password
        </label>
        <SelectField
          label="Role"
          value={role}
          options={ROLE_OPTIONS}
          placeholder="Choose a role"
          onChange={(value) => {
            setRole(value);
            form.onChange("role", validateStaffRole(value || null));
          }}
          error={form.errors.role}
          inputRef={form.ref("role")}
        />
        <FormMessage>{formError}</FormMessage>
        <FormMessage tone="success">{created ? `Account created for ${created}.` : null}</FormMessage>
        <button type="submit" className="btn btn-primary w-full sm:w-auto" disabled={submitting || !online}>
          {submitting ? "Creating…" : "Create account"}
        </button>
      </form>
    </section>
  );
}
