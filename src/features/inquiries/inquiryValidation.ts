// A reply is required (non-blank). No maximum length is documented, so none is invented.
export function validateReply(text: string): string | null {
  return text.trim() === "" ? "Write a reply first." : null;
}
