import { getDashboard } from '../../../api/portalApi'
import FormMessage from '../../../components/form/FormMessage'
import OfflineNotice from '../../../components/form/OfflineNotice'
import { useApiResource } from '../../../hooks/useApiResource'
import EarningsChart from './EarningsChart'
import QualityChart from './QualityChart'
import TrendBarChart from './TrendBarChart'
import { scaleGroup, scaleSeries } from './chartScale'

// Your own records only (REQ-FUNC-PORTAL.5). The request has NO query parameters (TBD-35: the backend
// default of 6 months is used). Only the known fields are read, by name: nothing else reaches the DOM.
export default function DashboardView() {
  const { data, loading, error, reload } = useApiResource((signal) => getDashboard(undefined, signal))

  // The empty state is decided by the scale alone: no comparison on the values themselves.
  const anyData =
    data !== null &&
    (scaleSeries(data.volumeTrend.map((p) => p.totalVolumeLiters)).hasData ||
      scaleGroup([data.qualityTrend.map((p) => p.averageFatPercent), data.qualityTrend.map((p) => p.averageSnfPercent)])
        .hasData ||
      scaleGroup([
        data.earningsTrend.map((p) => p.earnedAmount),
        data.earningsTrend.map((p) => p.paidAmount),
        data.earningsTrend.map((p) => p.reversedAmount),
      ]).hasData)

  return (
    <>
      <OfflineNotice />
      <p className="page-subtitle">Your own records only. They are never compared with other Farmers.</p>
      {loading && data === null && error === null && <p role="status">Loading your dashboard…</p>}
      {error !== null && (
        <div className="space-y-2">
          <FormMessage>{`Could not load your dashboard. ${error}`}</FormMessage>
          <button type="button" className="btn btn-secondary" onClick={reload}>
            Try again
          </button>
        </div>
      )}
      {data !== null && !anyData && (
        <div className="card p-6">
          <p>No deliveries yet. Your trends will appear here after your first milk delivery is recorded.</p>
        </div>
      )}
      {data !== null && anyData && (
        <div className="space-y-4">
          <TrendBarChart points={data.volumeTrend} />
          <QualityChart points={data.qualityTrend} />
          <EarningsChart points={data.earningsTrend} />
        </div>
      )}
    </>
  )
}
