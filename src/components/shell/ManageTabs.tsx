import { NavLink } from 'react-router-dom'

const TABS = [
  { to: '/farmers', label: 'Farmers' },
  { to: '/collection-centers', label: 'Collection Centers' },
]

// Tab-style strip that links the two separate routes (the prototype shows one tabbed view).
export default function ManageTabs() {
  return (
    <nav aria-label="Farmers and Collection Centers" className="flex gap-1 border-b border-gray-200">
      {TABS.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          className={({ isActive }) =>
            `min-w-0 flex-1 justify-center px-3 text-center text-sm font-semibold no-underline sm:flex-none sm:px-4 ${
              isActive ? 'border-b-2 border-primary text-primary-dark' : 'text-gray-600 hover:text-secondary'
            }`
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  )
}
