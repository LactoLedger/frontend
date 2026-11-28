import { useId } from 'react'
import type { KeyboardEvent, RefObject } from 'react'

interface DecimalFieldProps {
  label: string
  value: string
  error: string | null
  enterKeyHint: 'next' | 'done'
  inputRef: RefObject<HTMLInputElement | null>
  onChange: (value: string) => void
  onBlur: () => void
  onEnter?: () => void // "next": move to the following field instead of submitting
}

// type="text" on purpose: no spin buttons, no locale surprises, no scroll-wheel edits.
export default function DecimalField({
  label,
  value,
  error,
  enterKeyHint,
  inputRef,
  onChange,
  onBlur,
  onEnter,
}: DecimalFieldProps) {
  const id = useId()
  const errorId = `${id}-error`

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' && onEnter) {
      event.preventDefault()
      onEnter()
    }
  }

  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-medium">
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        type="text"
        className="field-input"
        inputMode="decimal"
        enterKeyHint={enterKeyHint}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        onKeyDown={handleKeyDown}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
      />
      <p id={errorId} role="alert" className="field-error mt-1 empty:mt-0">
        {error}
      </p>
    </div>
  )
}
