import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { usePortalAuth } from '../../auth/usePortalAuth'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import Icon from './Icon'
import type { IconName } from './Icon'
import NoInstallNote from '../../features/portal/NoInstallNote'
import UpdateBanner from './UpdateBanner'

const NAV_ITEMS: { to: string; label: string; icon: IconName }[] = [
  { to: '/portal/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { to: '/portal/receipts', label: 'Receipts', icon: 'receipts' },
  { to: '/portal/inquiries', label: 'Inquiries', icon: 'inquiries' },
]

// Layout for the Farmer Portal routes (SRS §4.1). Same responsive pattern as StaffShell with the
// Farmer palette. No Profile item (out of scope). Page content is rendered by the pages via <main>.
export default function PortalShell() {
  const { logout } = usePortalAuth()
  const online = useOnlineStatus()
  const navigate = useNavigate()

  function handleSignOut() {
    // Navigate first so the guard does not add a stale `from` to the login page.
    void navigate('/portal/login', { replace: true })
    logout()
  }

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-white px-4 py-2 md:min-h-screen md:w-56 md:shrink-0 lg:w-64 md:flex-col md:flex-nowrap md:items-stretch md:justify-start md:gap-0 md:border-b-0 md:bg-primary md:p-0">
        <div className="min-w-0 md:border-b md:border-white/10 md:px-6 md:py-6">
          <p className="text-lg font-bold tracking-tight text-primary md:text-xl md:text-white">LactoLedger</p>
          <p className="text-sm text-secondary md:mt-1 md:text-xs md:text-white/90">Farmer Portal</p>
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
          <button
            type="button"
            className="btn btn-secondary gap-3 md:justify-start md:border-transparent md:bg-transparent md:px-3 md:text-white/80 md:hover:bg-white/10"
            onClick={handleSignOut}
          >
            <span className="hidden md:inline-flex">
              <Icon name="logout" />
            </span>
            Sign out
          </button>
        </div>
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-white md:static md:order-2 md:flex-1 md:border-t-0 md:bg-transparent md:px-3 md:py-4"
        >
          <ul className="flex md:flex-col md:gap-1">
            {NAV_ITEMS.map((item) => (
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
        <NoInstallNote />
        <Outlet />
      </div>
    </div>
  )
}
