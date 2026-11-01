import { Outlet, useNavigate } from 'react-router-dom'
import { useAggregatorAuth } from '../../auth/useAggregatorAuth'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import Icon from './Icon'
import UpdateBanner from './UpdateBanner'

// Layout for the Aggregator Management routes (docs/ui_design.html, shell-aggregator). Read-only
// surface: no navigation links, and no link to any Staff or Farmer route. Pages render their own <main>.
export default function AggregatorShell() {
  const { logout } = useAggregatorAuth()
  const online = useOnlineStatus()
  const navigate = useNavigate()

  function handleSignOut() {
    // Navigate first so the guard does not add a stale `from` to the login page.
    void navigate('/aggregator/login', { replace: true })
    logout()
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-6 py-4">
          <p className="text-lg font-bold tracking-tight text-primary">
            LactoLedger <span className="ml-1 text-xs font-normal text-gray-500">Aggregator Management</span>
          </p>
          <div className="flex items-center gap-2">
            <span
              role="status"
              className={`rounded-full px-3 py-1 text-sm font-medium ${
                online ? 'bg-success-tint text-success' : 'bg-accent-tint text-accent-dark'
              }`}
            >
              {online ? 'Online' : 'Offline'}
            </span>
            <button type="button" className="btn btn-secondary gap-2" onClick={handleSignOut}>
              <Icon name="logout" />
              Sign out
            </button>
          </div>
        </div>
      </header>
      <UpdateBanner />
      <Outlet />
    </div>
  )
}
