import { useState } from 'react'

// REQ-NF-USAB-4.4: the Farmer Portal needs no installation. There is no install button here on
// purpose: the PWA start_url is "/", which opens the Staff login, so an installed icon would open the
// wrong screen. Dismissal lives in memory only (no storage): the note returns on the next visit.
export default function NoInstallNote() {
  const [dismissed, setDismissed] = useState(false)
  if (dismissed) return null
  return (
    <section aria-label="No installation needed" className="flex flex-wrap items-center gap-3 bg-primary-tint px-4 py-1 text-sm text-secondary">
      <p className="min-w-0 flex-1">
        You do not need to install an app. Open this page in your phone&apos;s browser whenever you need it.
      </p>
      <button type="button" className="btn btn-secondary" onClick={() => setDismissed(true)}>
        OK
      </button>
    </section>
  )
}
