import { useId } from "react";
import type { InputHTMLAttributes, Ref } from "react";

type NativeProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "onChange" | "value" | "id" | "aria-invalid" | "aria-describedby" | "className"
>;

interface TextFieldProps extends NativeProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string | null;
  inputRef?: Ref<HTMLInputElement>;
}

// Label, optional hint, input and the error directly under it, all wired for assistive technology.
export default function TextField({
  label,
  value,
  onChange,
  hint,
  error,
  inputRef,
  ...rest
}: TextFieldProps) {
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
      <input
        {...rest}
        ref={inputRef}
        id={id}
        className="field-input"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
      />
      <p id={errorId} role="alert" className="field-error">
        {error}
      </p>
    </div>
  );
}
