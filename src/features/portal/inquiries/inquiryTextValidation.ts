// Mirrors the backend only (REQ-FUNC-PORTAL.6): trimmed text of 1 to 1000 characters (TBD-36).
export const INQUIRY_MAX_CHARACTERS = 1000

export function validateInquiryText(text: string): string | null {
  const trimmed = text.trim()
  if (trimmed === '') return 'Write your question first.'
  if (trimmed.length > INQUIRY_MAX_CHARACTERS) return 'Please keep your Inquiry to 1000 characters or fewer.'
  return null
}

// The body is ONLY { inquiryText }: no Farmer id, no Collection Center id, no category (decision D3).
export function toInquiryBody(text: string): { inquiryText: string } {
  return { inquiryText: text.trim() }
}
