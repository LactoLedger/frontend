// Client mirror of the Proof of Payment file rules. It mirrors, never replaces, the backend.
// The file is financial data (REQ-FUNC-PDPA.1/.4): only a few header bytes are read here, and the
// file is never stored or logged.

// ASSUMPTION: the SRS gives no maximum size. 10 MB. The backend (Spring multipart, default 1 MB) and
// its reverse proxy (Nginx client_max_body_size, default 1 MB) must raise their limits to match.
export const PROOF_MAX_BYTES = 10 * 1024 * 1024

export type ProofKind = 'pdf' | 'jpeg' | 'png'

export const ACCEPTED_PROOF_TYPES: Record<string, ProofKind> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpeg',
  'image/jpg': 'jpeg',
  'image/png': 'png',
}
const EXTENSIONS: Record<string, ProofKind> = {
  pdf: 'pdf',
  jpg: 'jpeg',
  jpeg: 'jpeg',
  png: 'png',
}

export type ProofInspection =
  | { ok: true; kind: ProofKind }
  | { ok: false; reason: 'empty' | 'too-large' | 'wrong-type' }

const SIGNATURES: [ProofKind, number[]][] = [
  ['pdf', [0x25, 0x50, 0x44, 0x46, 0x2d]], // %PDF-
  ['jpeg', [0xff, 0xd8, 0xff]],
  ['png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
]

export function sniffProofKind(bytes: Uint8Array): ProofKind | null {
  for (const [kind, signature] of SIGNATURES) {
    if (bytes.length >= signature.length && signature.every((value, i) => bytes[i] === value)) {
      return kind
    }
  }
  return null
}

function declaredKind(file: File): ProofKind | null {
  const byType = ACCEPTED_PROOF_TYPES[file.type.toLowerCase()]
  if (byType) return byType
  const dot = file.name.lastIndexOf('.')
  if (dot < 0) return null
  return EXTENSIONS[file.name.slice(dot + 1).toLowerCase()] ?? null
}

// Blob.arrayBuffer exists in modern browsers and in jsdom (checked); FileReader is the fallback.
export function readBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer().then((buffer) => new Uint8Array(buffer))
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(new Error('Could not read the file'))
    reader.readAsArrayBuffer(blob)
  })
}

export async function inspectProofFile(file: File): Promise<ProofInspection> {
  if (file.size === 0) return { ok: false, reason: 'empty' }
  if (file.size > PROOF_MAX_BYTES) return { ok: false, reason: 'too-large' }
  const declared = declaredKind(file)
  if (!declared) return { ok: false, reason: 'wrong-type' }
  let sniffed: ProofKind | null
  try {
    sniffed = sniffProofKind(await readBytes(file.slice(0, 8)))
  } catch {
    return { ok: false, reason: 'wrong-type' }
  }
  // The declared type AND the real bytes must agree, so a renamed file is caught.
  return sniffed !== null && sniffed === declared
    ? { ok: true, kind: sniffed }
    : { ok: false, reason: 'wrong-type' }
}

export const PROOF_ERROR_TEXT: Record<'empty' | 'too-large' | 'wrong-type', string> = {
  'wrong-type': 'Choose a PDF, JPEG or PNG file.',
  empty: 'The file is empty.',
  'too-large': 'The file is larger than 10 MB.',
}

export const PROOF_KIND_LABEL: Record<ProofKind, string> = {
  pdf: 'PDF document',
  jpeg: 'JPEG image',
  png: 'PNG image',
}

export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}
