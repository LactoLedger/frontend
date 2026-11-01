import { Navigate, Route, Routes } from 'react-router-dom'
import AggregatorShell from '../components/shell/AggregatorShell'
import PortalShell from '../components/shell/PortalShell'
import StaffShell from '../components/shell/StaffShell'
import AggregatorDashboardPage from '../pages/aggregator/AggregatorDashboardPage'
import AggregatorLoginPage from '../pages/aggregator/AggregatorLoginPage'
import PortalDashboardPage from '../pages/portal/PortalDashboardPage'
import PortalInquiriesPage from '../pages/portal/PortalInquiriesPage'
import PortalLoginPage from '../pages/portal/PortalLoginPage'
import PortalReceiptsPage from '../pages/portal/PortalReceiptsPage'
import ForbiddenPage from '../pages/shared/ForbiddenPage'
import NotFoundPage from '../pages/shared/NotFoundPage'
import CollectionCentersPage from '../pages/staff/CollectionCentersPage'
import DisbursementsPage from '../pages/staff/DisbursementsPage'
import FarmersPage from '../pages/staff/FarmersPage'
import InquiriesPage from '../pages/staff/InquiriesPage'
import LoginPage from '../pages/staff/LoginPage'
import NewIntakePage from '../pages/staff/NewIntakePage'
import RequireAggregatorSession from './RequireAggregatorSession'
import RequirePortalSession from './RequirePortalSession'
import RequireStaffSession from './RequireStaffSession'

// Route table, mirrors SRS §4.1. Guards on the Staff/Admin, Farmer Portal and Aggregator routes are UX only; the backend enforces authorization.
export default function AppRoutes() {
  return (
    <Routes>
      {/* Assumption: "/" is not in SRS §4.1; added only because the PWA start_url is "/" */}
      <Route path="/" element={<Navigate to="/login" replace />} />

      {/* Staff/Admin */}
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireStaffSession />}>
        <Route element={<StaffShell />}>
          <Route path="/intake/new" element={<NewIntakePage />} />
          <Route path="/farmers" element={<FarmersPage />} />
          <Route path="/collection-centers" element={<CollectionCentersPage />} />
          <Route path="/disbursements" element={<DisbursementsPage />} />
          <Route path="/inquiries" element={<InquiriesPage />} />
        </Route>
      </Route>

      {/* Farmer Portal */}
      <Route path="/portal/login" element={<PortalLoginPage />} />
      {/* Assumption: "/portal" is not in SRS §4.1; redirects to the first Farmer Portal view */}
      <Route path="/portal" element={<Navigate to="/portal/dashboard" replace />} />
      <Route element={<RequirePortalSession />}>
        <Route element={<PortalShell />}>
          <Route path="/portal/dashboard" element={<PortalDashboardPage />} />
          <Route path="/portal/receipts" element={<PortalReceiptsPage />} />
          <Route path="/portal/inquiries" element={<PortalInquiriesPage />} />
        </Route>
      </Route>

      {/* Aggregator Management */}
      <Route path="/aggregator/login" element={<AggregatorLoginPage />} />
      {/* Assumption: "/aggregator" and "/aggregator/login" are not in SRS §4.1 (added like /portal) */}
      <Route path="/aggregator" element={<Navigate to="/aggregator/dashboard" replace />} />
      <Route element={<RequireAggregatorSession />}>
        <Route element={<AggregatorShell />}>
          <Route path="/aggregator/dashboard" element={<AggregatorDashboardPage />} />
        </Route>
      </Route>

      {/* All surfaces */}
      <Route path="/403" element={<ForbiddenPage />} />
      <Route path="/404" element={<NotFoundPage />} />
      {/* Redirect (not inline render) keeps the URL in line with the /404 row of the table */}
      <Route path="*" element={<Navigate to="/404" replace />} />
    </Routes>
  )
}
