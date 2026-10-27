import IntakeForm from '../../features/intake/IntakeForm'
import SavedIntakesPanel from '../../features/intake/queue/SavedIntakesPanel'

// Route: /intake/new (SRS §4.1)
export default function NewIntakePage() {
  return (
    <main className="!mx-0 !max-w-3xl">
      <h1 className="page-title">Record milk intake</h1>
      <p className="page-subtitle">Enter today's delivery details for a registered Farmer.</p>
      <IntakeForm />
      <SavedIntakesPanel />
    </main>
  )
}
