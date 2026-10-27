import { useAuth } from "../../auth/useAuth";
import OfflineNotice from "../../components/form/OfflineNotice";
import InquiryList from "../../features/inquiries/InquiryList";

// Route: /inquiries (SRS §4.1, E.5). Staff see the list read-only; only an Admin gets the reply
// composer (REQ-FUNC-PORTAL.8, UX only: the backend enforces it).
export default function InquiriesPage() {
  const { center } = useAuth();
  return (
    <main className="!mx-0 !max-w-2xl space-y-6">
      <div>
        <h1 className="page-title">Inquiries</h1>
        {center && (
          <p className="page-subtitle mt-1">Collection Center: {center.name}</p>
        )}
      </div>
      <OfflineNotice />
      <InquiryList />
    </main>
  );
}
