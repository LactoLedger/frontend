// Route: /aggregator/dashboard (SRS §4.1). Foundation only: the KPIs and the per-Center table come later.
export default function AggregatorDashboardPage() {
  return (
    <main className="!max-w-5xl">
      <h1 className="page-title">Network overview</h1>
      <p className="page-subtitle">
        Read-only, aggregate metrics across all Collection Centers. No individual Farmer, Intake, Ledger, or
        Disbursement record is viewable here.
      </p>
    </main>
  )
}
