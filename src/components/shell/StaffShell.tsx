import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../../auth/useAuth'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { discardDraftsUntilNextMount } from '../../features/intake/intakeDraft'
import QueueBadge from '../../features/intake/queue/QueueBadge'
import { useIntakeQueue } from '../../features/intake/queue/useIntakeQueue'
import { useQueueAutoFlush } from '../../features/intake/queue/useQueueAutoFlush'
import Icon from './Icon'
import type { IconName } from './Icon'
import InstallButton from './InstallButton'
import UpdateBanner from './UpdateBanner'

const NAV_ITEMS: { to: string; label: string; icon: IconName }[] = [
  { to: '/intake/new', label: 'Milk Intake', icon: 'intake' },
  { to: '/farmers', label: 'Farmers', icon: 'farmers' },
  { to: '/collection-centers', label: 'Collection Centers', icon: 'centers' },
  { to: '/disbursements', label: 'Disbursements', icon: 'disbursements' },
  { to: '/inquiries', label: 'Inquiries', icon: 'inquiries' },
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

  // One aside, two looks: a slim top bar plus a bottom nav on phones, a dark sidebar from md up.
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-white px-4 py-2 md:sticky md:top-0 md:h-dvh md:self-start md:w-56 md:shrink-0 lg:w-64 md:flex-col md:flex-nowrap md:items-stretch md:justify-start md:gap-0 md:border-b-0 md:bg-secondary md:p-0">
        <div className="min-w-0 md:border-b md:border-white/10 md:px-6 md:py-6">
          <p className="text-lg font-bold tracking-tight text-primary md:text-xl md:text-white">LactoLedger</p>
          {center ? (
            <p className="truncate text-sm text-secondary md:mt-1 md:text-xs md:text-white/70">
              {center.name} · {center.region}
            </p>
          ) : (
            <p className="text-sm text-secondary md:mt-1 md:text-xs md:text-white/70">Collection Center unavailable</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 md:order-3 md:flex-col md:items-stretch md:border-t md:border-white/10 md:px-3 md:py-4">
          <span
            role="status"
            className={`self-start rounded-full px-3 py-1 text-sm font-medium md:ml-3 ${
              online ? 'bg-success-tint text-success' : 'bg-accent-tint text-accent-dark'
            }`}
          >
            {online ? 'Online' : 'Offline'}
          </span>
          <QueueBadge />
          <button
            type="button"
            className="btn btn-secondary gap-3 md:justify-start md:border-transparent md:bg-transparent md:px-3 md:text-white/80 md:hover:bg-white/10"
            onClick={handleLogout}
          >
            <span className="hidden md:inline-flex">
              <Icon name="logout" />
            </span>
            Log out
          </button>
        </div>
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-white md:static md:order-2 md:min-h-0 md:flex-1 md:overflow-y-auto md:border-t-0 md:bg-transparent md:px-3 md:py-4"
        >
          <ul className="flex md:flex-col md:gap-1">
            {navItems.map((item) => (
              <li key={item.to} className="flex-1 md:flex-none">
                <NavLink
                  to={item.to}
                  className={({ isActive }) =>
                    `nav-link flex h-full min-h-[44px] w-full items-center justify-center gap-3 px-1 text-center text-xs font-medium no-underline md:justify-start md:rounded-lg md:px-3 md:py-2.5 md:text-left md:text-sm ${
                      isActive ? 'bg-primary-tint text-primary-dark md:bg-white/10 md:text-white' : 'text-secondary md:text-white/80 md:hover:bg-white/10'
                    }`
                  }
                >
                  <span className="hidden md:inline-flex">
                    <Icon name={item.icon} />
                  </span>
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0">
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
    </div>
  )
}
