import ReceiptsView from '../../features/portal/receipts/ReceiptsView'

// Route: /portal/receipts (SRS §4.1)
export default function PortalReceiptsPage() {
  return (
    <main>
      <h1 className="page-title">Your receipts</h1>
      <ReceiptsView />
    </main>
  )
}
