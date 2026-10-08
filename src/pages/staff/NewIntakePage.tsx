import IntakeForm from '../../features/intake/IntakeForm'
import SavedIntakesPanel from '../../features/intake/queue/SavedIntakesPanel'

// Route: /intake/new (SRS §4.1)
export default function NewIntakePage() {
  return (
    <main>
      <h1 className="text-2xl font-bold text-primary">New Milk Intake Record</h1>
      <IntakeForm />
      <SavedIntakesPanel />
    </main>
  )
}
