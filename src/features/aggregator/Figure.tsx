import { toScale2Text } from './decimalText'

// One aggregate value as text. A null average (no Intakes) is an en dash with a visually hidden reason.
export default function Figure({ value }: { value: number | string | null }) {
  if (value === null) {
    return (
      <>
        <span aria-hidden="true">–</span>
        <span className="sr-only">No Intakes in this period</span>
      </>
    )
  }
  return <>{toScale2Text(value)}</>
}
