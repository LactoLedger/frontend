// Exact decimal-string helpers. No Number() or parseFloat anywhere in comparisons.
export interface ParsedDecimal {
  integerDigits: string // leading zeros stripped; "0" for a zero integer part
  fractionDigits: string // as typed (may be empty)
}

const DECIMAL_PATTERN = /^\d+(\.\d+)?$/

export function parseDecimalString(input: string): ParsedDecimal | null {
  const text = input.trim()
  if (!DECIMAL_PATTERN.test(text)) return null
  const [integerPart, fractionPart = ''] = text.split('.')
  return {
    integerDigits: integerPart.replace(/^0+(?=\d)/, ''),
    fractionDigits: fractionPart,
  }
}

// Compares by integer length, integer digits, then fraction digits padded to equal length.
export function compareDecimal(a: string, b: string): -1 | 0 | 1 {
  const left = parseDecimalString(a)
  const right = parseDecimalString(b)
  if (!left || !right) throw new Error('compareDecimal needs valid decimal strings')

  if (left.integerDigits.length !== right.integerDigits.length) {
    return left.integerDigits.length < right.integerDigits.length ? -1 : 1
  }
  if (left.integerDigits !== right.integerDigits) {
    return left.integerDigits < right.integerDigits ? -1 : 1
  }
  const width = Math.max(left.fractionDigits.length, right.fractionDigits.length)
  const leftFraction = left.fractionDigits.padEnd(width, '0')
  const rightFraction = right.fractionDigits.padEnd(width, '0')
  if (leftFraction === rightFraction) return 0
  return leftFraction < rightFraction ? -1 : 1
}
