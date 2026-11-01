// Styling: Tailwind CSS is an assumption, not a decision (TBD-11 is open). Tokens live in src/index.css.
import { BrowserRouter } from 'react-router-dom'
import AggregatorAuthProvider from './auth/AggregatorAuthProvider'
import AuthProvider from './auth/AuthProvider'
import PortalAuthProvider from './auth/PortalAuthProvider'
import AppRoutes from './routes/AppRoutes'

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <PortalAuthProvider>
          <AggregatorAuthProvider>
            <AppRoutes />
          </AggregatorAuthProvider>
        </PortalAuthProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
