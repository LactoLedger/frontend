import { useState } from 'react'
import { useInstallPrompt } from '../../hooks/useInstallPrompt'

// Dismissal lives in memory only (no localStorage): it returns on the next visit.
export default function InstallButton() {
  const { canInstall, install } = useInstallPrompt()
  const [dismissed, setDismissed] = useState(false)
  if (!canInstall || dismissed) return null
  return (
    <div className="flex flex-wrap items-center gap-3 bg-primary-tint px-4 py-1 text-sm text-secondary">
      <p className="min-w-0 flex-1">An installed app keeps saved Intakes safer on this device.</p>
      <button type="button" className="btn btn-primary" onClick={() => void install()}>
        Install LactoLedger on this device
      </button>
      <button type="button" className="btn btn-secondary" onClick={() => setDismissed(true)}>
        Not now
      </button>
    </div>
  )
}
