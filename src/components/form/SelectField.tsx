import { useId } from "react";
import type { Ref } from "react";

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectFieldProps {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  /** Adds an empty first option, e.g. "Choose a role". */
  placeholder?: string;
  hint?: string;
  error?: string | null;
  disabled?: boolean;
  inputRef?: Ref<HTMLSelectElement>;
}

// Native select: works with every phone keyboard and screen reader.
export default function SelectField({
  label,
  value,
  options,
  onChange,
  placeholder,
  hint,
  error,
  disabled,
  inputRef,
}: SelectFieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null]
    .filter(Boolean)
    .join(" ");

  return (
    <div>
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      {hint && (
        <p id={hintId} className="text-sm text-secondary">
          {hint}
        </p>
      )}
      <select
        ref={inputRef}
        id={id}
        className="field-input"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <p id={errorId} role="alert" className="field-error">
        {error}
      </p>
    </div>
  );
}
