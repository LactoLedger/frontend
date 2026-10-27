import DisbursementsView from "../../features/disbursements/DisbursementsView";

// Route: /disbursements (SRS §4.1, E.4). Staff see the list and details read-only; only an Admin gets
// the forms (REQ-FUNC-DISB.1, .6, .7; TBD-07 is OPEN, UX only: the backend enforces it).
export default function DisbursementsPage() {
  return (
    <main className="!mx-0 !max-w-6xl space-y-6">
      <div>
        <h1 className="page-title">Disbursements</h1>
        <p className="page-subtitle">Track payments from initiation through confirmation.</p>
      </div>
      <DisbursementsView />
    </main>
  );
}
