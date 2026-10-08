import { useRegisterSW } from 'virtual:pwa-register/react'

// registerType is "prompt": a new version never reloads the page by itself, which would lose typed values.
export default function UpdateBanner() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW()
  if (!needRefresh) return null
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 bg-primary-tint px-4 py-1 text-sm">
      <p>A new version is ready.</p>
      <button type="button" className="btn btn-secondary" onClick={() => void updateServiceWorker(true)}>
        Reload
      </button>
    </div>
  )
}
