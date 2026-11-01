import DashboardView from '../../features/portal/dashboard/DashboardView'

// Route: /portal/dashboard (SRS §4.1)
export default function PortalDashboardPage() {
  return (
    <main>
      <h1 className="page-title">Your dashboard</h1>
      <DashboardView />
    </main>
  )
}
