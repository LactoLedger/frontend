import InquiriesView from '../../features/portal/inquiries/InquiriesView'

// Route: /portal/inquiries (SRS §4.1)
export default function PortalInquiriesPage() {
  return (
    <main>
      <h1 className="page-title">Inquiries</h1>
      <InquiriesView />
    </main>
  )
}
