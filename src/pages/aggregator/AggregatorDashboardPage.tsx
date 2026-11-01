import AggregateDashboardView from '../../features/aggregator/AggregateDashboardView'

// Route: /aggregator/dashboard (SRS §4.1, E.11). Read-only: the view holds the content.
export default function AggregatorDashboardPage() {
  return (
    <main className="!max-w-5xl">
      <h1 className="page-title">Network overview</h1>
      <AggregateDashboardView />
    </main>
  )
}
