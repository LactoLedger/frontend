import { useCallback, useRef, useState } from "react";

type Errors<F extends string> = Partial<Record<F, string>>;

// Inline field errors (REQ-NF-USAB-4.2): shown on blur and submit; once a field has shown an
// error it is revalidated on every change; a failed submit focuses the first invalid field.
export function useFormErrors<F extends string>(order: readonly F[]) {
  const [errors, setErrors] = useState<Errors<F>>({});
  const live = useRef(new Set<F>());
  const elements = useRef<Partial<Record<F, HTMLElement | null>>>({});

  const setError = useCallback((field: F, message: string | null) => {
    setErrors((current) => {
      const next = { ...current };
      if (message) {
        next[field] = message;
        live.current.add(field);
      } else {
        delete next[field];
      }
      return next;
    });
  }, []);

  const onChange = useCallback(
    (field: F, message: string | null) => {
      if (live.current.has(field)) setError(field, message);
    },
    [setError],
  );

  const ref = useCallback(
    (field: F) => (element: HTMLElement | null) => {
      elements.current[field] = element;
    },
    [],
  );

  // Returns true when everything is valid; otherwise shows all errors and focuses the first.
  const check = useCallback(
    (found: Errors<F>): boolean => {
      setErrors(found);
      for (const field of order) {
        if (found[field] !== undefined) live.current.add(field);
      }
      const first = order.find((field) => found[field] !== undefined);
      if (first) elements.current[first]?.focus();
      return first === undefined;
    },
    [order],
  );

  const reset = useCallback(() => {
    live.current.clear();
    setErrors({});
  }, []);

  return { errors, setError, onChange, ref, check, reset };
}

export function collect<F extends string>(checks: [F, string | null][]): Errors<F> {
  const found: Errors<F> = {};
  for (const [field, message] of checks) {
    if (message) found[field] = message;
  }
  return found;
}
