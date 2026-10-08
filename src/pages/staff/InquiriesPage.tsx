import OfflineNotice from "../../components/form/OfflineNotice";
import InquiryList from "../../features/inquiries/InquiryList";

// Route: /inquiries (SRS §4.1, E.5). Staff see the list read-only; only an Admin gets the reply
// composer (REQ-FUNC-PORTAL.8, UX only: the backend enforces it).
export default function InquiriesPage() {
  return (
    <main className="space-y-6">
      <h1 className="text-2xl font-bold text-primary">Inquiries</h1>
      <OfflineNotice />
      <InquiryList />
    </main>
  );
}
