import { useId } from "react";
import type { Ref, TextareaHTMLAttributes } from "react";

type NativeProps = Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  "onChange" | "value" | "id" | "aria-invalid" | "aria-describedby" | "className"
>;

interface TextAreaFieldProps extends NativeProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string | null;
  /** When set, shows "N characters left" under the box. */
  maxCharacters?: number;
  inputRef?: Ref<HTMLTextAreaElement>;
}

export default function TextAreaField({
  label,
  value,
  onChange,
  hint,
  error,
  maxCharacters,
  inputRef,
  ...rest
}: TextAreaFieldProps) {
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
      <textarea
        {...rest}
        ref={inputRef}
        id={id}
        className="field-input field-textarea"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
      />
      {maxCharacters !== undefined && (
        <p className="text-sm text-secondary">
          {Math.max(maxCharacters - value.length, 0)} characters left
        </p>
      )}
      <p id={errorId} role="alert" className="field-error">
        {error}
      </p>
    </div>
  );
}
