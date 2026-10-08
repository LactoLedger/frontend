import { useState } from "react";
import { generateIdempotencyKey } from "../intake/queue/uuid";

// One Idempotency-Key per "intent" (PROPOSED extension of ADR-0007, backend not implemented):
// - generated on the first submit attempt;
// - REUSED only when retrying after an UNKNOWN outcome with identical values;
// - regenerated after any definitive result (success or 4xx) via release(), or when any value
//   changes (the fingerprint differs).
export class IntentKey {
  private current: { key: string; fingerprint: string } | null = null;
  private readonly generate: () => string;

  constructor(generate: () => string = generateIdempotencyKey) {
    this.generate = generate;
  }

  acquire(fingerprint: string): string {
    if (this.current && this.current.fingerprint === fingerprint) return this.current.key;
    this.current = { key: this.generate(), fingerprint };
    return this.current.key;
  }

  release(): void {
    this.current = null;
  }
}

// A stable IntentKey for the life of the component (it holds the key between attempts).
export function useIntentKey(): IntentKey {
  const [intent] = useState(() => new IntentKey());
  return intent;
}
