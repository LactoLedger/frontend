import { useEffect, useId, useRef, useState } from "react";
import type { ChangeEvent, Ref } from "react";
import {
  formatFileSize,
  inspectProofFile,
  PROOF_ERROR_TEXT,
  PROOF_KIND_LABEL,
} from "./proofFile";
import type { ProofKind } from "./proofFile";

interface ProofUploadProps {
  /** Fieldset legend, e.g. "Proof of Payment" or "Justification file". */
  legend: string;
  /** The chosen valid file, or null (nothing chosen, removed, or refused). Never uploads by itself. */
  onChange: (file: File | null) => void;
  disabled?: boolean;
  /** Parent-level message, e.g. "Choose a file first". */
  error?: string | null;
  firstInputRef?: Ref<HTMLInputElement>;
}

interface Picked {
  file: File;
  kind: ProofKind;
}

const BUTTON =
  "btn btn-secondary inline-flex min-h-[44px] w-full sm:w-auto cursor-pointer items-center has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent";

// The preview is an object URL created in an effect and revoked in its cleanup, so it is revoked
// when the file is replaced or removed and when the component unmounts. It is never stored.
function Preview({ file }: { file: Blob }) {
  const imageRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    if (typeof URL.createObjectURL !== "function") return;
    const url = URL.createObjectURL(file);
    if (imageRef.current) imageRef.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <img ref={imageRef} alt="Preview of the chosen image" className="h-auto max-h-48 max-w-full rounded-md" />;
}

// The Proof of Payment file is financial data (REQ-FUNC-PDPA.1/.4): it stays in memory only. The
// preview is an object URL that is revoked on replace, on remove and on unmount. The file name is
// never shown, logged or put in a URL.
export default function ProofUpload({ legend, onChange, disabled, error, firstInputRef }: ProofUploadProps) {
  const id = useId();
  const [picked, setPicked] = useState<Picked | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const latest = useRef(0); // ignores a slow inspection of an earlier pick

  async function handlePick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    event.target.value = ""; // picking the same file again must fire a change
    if (!file) return;
    const ticket = ++latest.current;
    setPicked(null);
    onChange(null);
    const result = await inspectProofFile(file);
    if (ticket !== latest.current) return;
    if (!result.ok) {
      setProblem(PROOF_ERROR_TEXT[result.reason]);
      return;
    }
    setProblem(null);
    setPicked({ file, kind: result.kind });
    onChange(file);
  }

  function handleRemove() {
    latest.current += 1;
    setPicked(null);
    setProblem(null);
    onChange(null);
  }

  const shownError = problem ?? error ?? null;
  const errorId = `${id}-error`;

  return (
    <fieldset disabled={disabled} aria-describedby={shownError ? errorId : undefined} className="min-w-0 space-y-2">
      <legend className="font-medium">{legend}</legend>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <label className={BUTTON}>
          Take a photo
          <input
            ref={firstInputRef}
            type="file"
            accept="image/jpeg,image/png"
            capture="environment"
            className="sr-only"
            onChange={(event) => void handlePick(event)}
          />
        </label>
        <label className={BUTTON}>
          Choose a file
          <input
            type="file"
            accept="application/pdf,image/jpeg,image/png"
            className="sr-only"
            onChange={(event) => void handlePick(event)}
          />
        </label>
      </div>
      <p id={errorId} role="alert" className="field-error">
        {shownError}
      </p>
      {picked && (
        <div className="min-w-0 space-y-2 rounded-md bg-primary-tint p-3">
          <p>
            {PROOF_KIND_LABEL[picked.kind]}, {formatFileSize(picked.file.size)}
          </p>
          {picked.kind !== "pdf" && <Preview file={picked.file} />}
          <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={handleRemove}>
            Remove file
          </button>
        </div>
      )}
    </fieldset>
  );
}
