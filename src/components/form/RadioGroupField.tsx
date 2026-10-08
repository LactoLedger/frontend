import { useId } from "react";
import type { Ref } from "react";
import type { SelectOption } from "./SelectField";

interface RadioGroupFieldProps {
  legend: string;
  /** null = nothing chosen (no preselected value). */
  value: string | null;
  options: SelectOption[];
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
    <fieldset aria-describedby={describedBy || undefined}>
      <legend className="font-medium">{legend}</legend>
      {hint && (
        <p id={hintId} className="text-sm text-secondary">
          {hint}
        </p>
      )}
      {options.map((option, index) => (
        <label key={option.value} className="flex min-h-[44px] items-center gap-3">
          <input
            ref={index === 0 ? firstInputRef : undefined}
            type="radio"
            name={id}
            value={option.value}
            checked={value === option.value}
            disabled={disabled}
            onChange={() => onChange(option.value)}
            aria-invalid={error ? true : undefined}
            className="h-5 w-5"
          />
          {option.label}
        </label>
      ))}
      <p id={errorId} role="alert" className="field-error">
        {error}
      </p>
    </fieldset>
  );
}
