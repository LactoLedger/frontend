import { useState } from 'react'
import FormMessage from '../../components/form/FormMessage'
import OfflineNotice from '../../components/form/OfflineNotice'
import Pagination from '../../components/form/Pagination'
import SelectField from '../../components/form/SelectField'
import { PAGE_SIZES } from '../../components/form/pageSizes'
import CenterTable from './CenterTable'
import KpiCards from './KpiCards'
import VolumeBars from './VolumeBars'
import { scaleBars } from './barScale'
import { joinCenters } from './joinCenters'
import type { ReportParts } from './joinCenters'
import { PERIOD_OPTIONS, periodRange, periodText } from './periodPresets'
import type { PeriodId } from './periodPresets'
import { useAggregateReport } from './useAggregateReport'

// READ-ONLY by design (REQ-FUNC-AUTH.4). The only controls here are the Period select, the Pagination
// buttons and Per page select, and "Try again" in the error state. No form, no text input, no link, no
// row click, no export, and no verb that implies a change. Everything shown is a value the backend sent.
const FOOTNOTE = 'No per-Farmer record is available on this dashboard by design. Figures are totals per Collection Center.'

function Body({ report, onRetry, onPage, onLimit, limit, busy }: BodyProps) {
  const joined = joinCenters(report)
  if (joined.kind === 'mismatch') {
    return <MismatchNotice onRetry={onRetry} />
  }
  const meta = report.metas[0]
  return (
    <>
      <KpiCards volume={report.volume} quality={report.quality} payouts={report.payouts} />
      {meta !== null && meta.total === 0 ? (
        <p className="card p-6">No Collection Centers are registered yet.</p>
      ) : (
        <>
          {!scaleBars([report.volume.totalVolumeLiters]).hasData && (
            <p className="rounded-md bg-primary-tint p-3">No milk was recorded in this period.</p>
          )}
          <VolumeBars rows={joined.rows} />
          <CenterTable rows={joined.rows} total={meta?.total ?? 0} />
          <Pagination meta={meta} limit={limit} onPageChange={onPage} onLimitChange={onLimit} disabled={busy} />
        </>
      )}
    </>
  )
}

interface BodyProps {
  report: ReportParts
  onRetry: () => void
  onPage: (page: number) => void
  onLimit: (limit: number) => void
  limit: number
  busy: boolean
}

function MismatchNotice({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="space-y-2">
      <FormMessage>The figures could not be matched. Please try again.</FormMessage>
      <button type="button" className="btn btn-secondary" onClick={onRetry}>
        Try again
      </button>
    </div>
  )
}

export default function AggregateDashboardView() {
  const [periodId, setPeriodId] = useState<PeriodId>('this-month')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState<number>(PAGE_SIZES[0])
  const { report, loading, error, reload } = useAggregateReport({ period: periodRange(periodId), page, limit })

  const changePeriod = (value: string) => {
    setPeriodId(value as PeriodId)
    setPage(1)
  }
  const changeLimit = (value: number) => {
    setLimit(value)
    setPage(1)
  }

  return (
    <div className="space-y-6">
      <p className="page-subtitle">
        Read-only, aggregate metrics across all Collection Centers. No individual Farmer, Intake, Ledger, or
        Disbursement record is viewable here.
      </p>
      <div className="max-w-sm">
        <SelectField label="Period" value={periodId} options={PERIOD_OPTIONS} onChange={changePeriod} />
      </div>
      {report !== null && <p>{periodText(report.volume.period)}</p>}
      <OfflineNotice />
      {loading && <p role="status">Loading the network overview…</p>}
      {error !== null && (
        <div className="space-y-2">
          <FormMessage>{`Could not load the network overview. ${error}`}</FormMessage>
          {report !== null && <p>Showing the previous figures.</p>}
          <button type="button" className="btn btn-secondary" onClick={reload}>
            Try again
          </button>
        </div>
      )}
      {report !== null && (
        <Body report={report} onRetry={reload} onPage={setPage} onLimit={changeLimit} limit={limit} busy={loading} />
      )}
      <p className="text-sm text-secondary">{FOOTNOTE}</p>
    </div>
  )
}
