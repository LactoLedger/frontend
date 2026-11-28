import { useId } from "react";
import type { ReactNode, Ref } from "react";
import type { SelectOption } from "./SelectField";

export interface RadioOption extends SelectOption {
  /** Disables this option only (the group-level `disabled` disables all of them). */
  disabled?: boolean;
  /** Extra text or a link shown under the option, for example why it is disabled. */
  note?: ReactNode;
}

interface RadioGroupFieldProps {
  legend: string;
  /** null = nothing chosen (no preselected value). */
  value: string | null;
  options: RadioOption[];
  onChange: (value: string) => void;
  hint?: string;
  error?: string | null;
  disabled?: boolean;
  /** Ref to the first radio, so a failed submit can focus the group. */
  firstInputRef?: Ref<HTMLInputElement>;
}

export default function RadioGroupField({
  legend,
  value,
  options,
  onChange,
  hint,
  error,
  disabled,
  firstInputRef,
}: RadioGroupFieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null]
    .filter(Boolean)
    .join(" ");

  return (
    <fieldset aria-describedby={describedBy || undefined} className="min-w-0">
      <legend className="font-medium">{legend}</legend>
      {hint && (
        <p id={hintId} className="text-sm text-secondary">
          {hint}
        </p>
      )}
      {options.map((option, index) => (
        <div key={option.value}>
          <label className="flex min-h-[44px] items-center gap-3">
            <input
              ref={index === 0 ? firstInputRef : undefined}
              type="radio"
              name={id}
              value={option.value}
              checked={value === option.value}
              disabled={disabled || option.disabled}
              onChange={() => onChange(option.value)}
              aria-invalid={error ? true : undefined}
              className="h-5 w-5"
            />
            {option.label}
          </label>
          {option.note && <p className="ml-8 text-sm text-secondary">{option.note}</p>}
        </div>
      ))}
      <p id={errorId} role="alert" className="field-error">
        {error}
      </p>
    </fieldset>
  );
}
