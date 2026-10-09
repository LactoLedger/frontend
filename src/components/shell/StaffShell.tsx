import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../../auth/useAuth'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { discardDraftsUntilNextMount } from '../../features/intake/intakeDraft'
import QueueBadge from '../../features/intake/queue/QueueBadge'
import { useIntakeQueue } from '../../features/intake/queue/useIntakeQueue'
import { useQueueAutoFlush } from '../../features/intake/queue/useQueueAutoFlush'
import InstallButton from './InstallButton'
import UpdateBanner from './UpdateBanner'

const NAV_ITEMS = [
  { to: '/intake/new', label: 'Intake' },
  { to: '/farmers', label: 'Farmers' },
  { to: '/collection-centers', label: 'Collection Centers' },
  { to: '/disbursements', label: 'Disbursements' },
  { to: '/inquiries', label: 'Inquiries' },
]

// Layout for the Staff/Admin routes (SRS §4.1). Page content is rendered by the pages via <main>.
export default function StaffShell() {
  const { center, centerNotice, refreshCenter, logout, limited, canSignInAgain, signInAgain } = useAuth()
  const online = useOnlineStatus()
  const { unsent } = useIntakeQueue()
  useQueueAutoFlush()

  // Limited mode: only recording Intakes works (UX only; the backend decides).
  const navItems = limited ? NAV_ITEMS.slice(0, 1) : NAV_ITEMS

  function handleLogout() {
    if (unsent > 0) {
      const ok = window.confirm(
        unsent === 1
          ? '1 Intake is saved on this device and not sent yet. It stays on this device and is sent after you sign in again. Log out anyway?'
          : `${unsent} Intakes are saved on this device and not sent yet. They stay on this device and are sent after you sign in again. Log out anyway?`,
      )
      if (!ok) return
    }
    discardDraftsUntilNextMount() // typed, unsaved values must not reach the next person
    void logout()
  }

  return (
    <div className="flex min-h-screen flex-col md:flex-row-reverse">
      <div className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-white px-4 py-2">
          <div className="min-w-0">
            <p className="text-lg font-bold text-primary">LactoLedger</p>
            {center ? (
              <p className="truncate text-sm text-secondary">
                {center.name} · {center.region}
              </p>
            ) : (
              <p className="text-sm text-secondary">Collection Center unavailable</p>
            )}
          </div>
          <div className="flex items-center gap-3">
            <span
              role="status"
              className={`rounded-full px-3 py-1 text-sm font-medium ${
                online ? 'bg-success-tint text-success' : 'bg-accent-tint text-accent-dark'
              }`}
            >
              {online ? 'Online' : 'Offline'}
            </span>
            <QueueBadge />
            <button type="button" className="btn btn-secondary" onClick={handleLogout}>
              Log out
            </button>
          </div>
        </header>
        <UpdateBanner />
        <InstallButton />
        {limited && (
          <div className="flex flex-wrap items-center gap-3 bg-accent-tint px-4 py-2 text-secondary" role="status">
            <p className="min-w-0 flex-1">
              Your sign-in has expired. You can keep recording Intakes. They will be sent after you sign in again.
            </p>
            {online && canSignInAgain && (
              <button type="button" className="btn btn-primary" onClick={() => void signInAgain()}>
                Sign in to send
              </button>
            )}
          </div>
        )}
        {centerNotice && (
          <div className="flex flex-wrap items-center gap-3 bg-accent-tint px-4 py-1 text-sm text-secondary" role="status">
            <p>Could not load your Collection Center: {centerNotice}</p>
            <button type="button" className="btn btn-secondary" onClick={() => void refreshCenter()}>
              Try again
            </button>
          </div>
        )}
        <Outlet />
      </div>
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-white md:static md:w-56 md:shrink-0 md:border-t-0 md:border-r"
      >
        <ul className="flex md:flex-col md:p-2">
          {navItems.map((item) => (
            <li key={item.to} className="flex-1 md:flex-none">
              <NavLink
                to={item.to}
                className={({ isActive }) =>
                  `nav-link flex h-full min-h-[44px] w-full items-center justify-center px-1 text-center text-xs font-medium no-underline md:justify-start md:rounded-md md:px-3 md:text-left md:text-base ${
                    isActive ? 'bg-primary-tint text-primary-dark' : 'text-secondary'
                  }`
                }
              >
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
