import Figure from './Figure'
import type { CenterRow } from './joinCenters'

interface CenterTableProps {
  rows: CenterRow[]
  /** meta.total from the response: a server number, not computed here. */
  total: number
}

function Cell({ label, value }: { label: string; value: number | string | null }) {
  return (
    <td data-label={label} className="tabular-nums">
      <Figure value={value} />
    </td>
  )
}

// One row per Collection Center, in the order received (name, then id). The id is only the React key.
export default function CenterTable({ rows, total }: CenterTableProps) {
  return (
    <table className="responsive-table aggregate-table">
      <caption className="p-3 text-left text-sm font-semibold">{total === 1 ? '1 Collection Center' : `${total} Collection Centers`}</caption>
      <thead>
        <tr>
          <th scope="col">Collection Center</th>
          <th scope="col">Region</th>
          <th scope="col">Volume (L)</th>
          <th scope="col">Avg Fat%</th>
          <th scope="col">Avg SNF%</th>
          <th scope="col">Payout earned</th>
          <th scope="col">Disbursed</th>
          <th scope="col">Reversed</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.collectionCenterId}>
            <th scope="row">{row.name}</th>
            <td data-label="Region">{row.region}</td>
            <Cell label="Volume (L)" value={row.volume} />
            <Cell label="Avg Fat%" value={row.fat} />
            <Cell label="Avg SNF%" value={row.snf} />
            <Cell label="Payout earned" value={row.earned} />
            <Cell label="Disbursed" value={row.paid} />
            <Cell label="Reversed" value={row.reversed} />
          </tr>
        ))}
      </tbody>
    </table>
  )
}
