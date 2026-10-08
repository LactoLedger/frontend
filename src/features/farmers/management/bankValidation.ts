// Only the documented limits (REQ-FUNC-FARMCC.3). No digits-only or length-pattern rule: TBD-16 is open.
export const BANK_NAME_MAX = 100;
export const ACCOUNT_NUMBER_MAX_CHARS = 50;
export const ACCOUNT_NUMBER_MAX_BYTES = 150;
export const HOLDER_NAME_MAX = 100;

export function validateBankName(text: string): string | null {
  const value = text.trim();
  if (value === "") return "Enter the name of the bank.";
  if (value.length > BANK_NAME_MAX) return "The bank name can have at most 100 characters.";
  return null;
}

export function validateAccountNumber(text: string): string | null {
  const value = text.trim();
  if (value === "") return "Enter the account number.";
  if (value.length > ACCOUNT_NUMBER_MAX_CHARS) {
    return "The account number can have at most 50 characters.";
  }
  if (new TextEncoder().encode(value).length > ACCOUNT_NUMBER_MAX_BYTES) {
    return "The account number is too long.";
  }
  return null;
}

export function validateAccountHolderName(text: string): string | null {
  const value = text.trim();
  if (value === "") return "Enter the account holder's name.";
  if (value.length > HOLDER_NAME_MAX) {
    return "The account holder's name can have at most 100 characters.";
  }
  return null;
}
