import DisbursementsView from "../../features/disbursements/DisbursementsView";

// Route: /disbursements (SRS §4.1, E.4). Staff see the list and details read-only; only an Admin gets
// the forms (REQ-FUNC-DISB.1, .6, .7; TBD-07 is OPEN, UX only: the backend enforces it).
export default function DisbursementsPage() {
  return (
    <main className="space-y-6">
      <h1 className="text-2xl font-bold text-primary">Disbursements</h1>
      <DisbursementsView />
    </main>
  );
}
