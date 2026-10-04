import { Link } from 'react-router-dom'

// Route: /403 (SRS §4.1). Serves all three surfaces (REQ-FUNC-AUTH.3/.6, REQ-FUNC-PORTAL.10).
// Client-side role checks are UX only, never security. Authorization is enforced by the backend.
export default function ForbiddenPage() {
  return (
    <main>
      <h1>403 Forbidden</h1>
      <p>You do not have access to this page.</p>
      <Link to="/login">Back to login</Link>
    </main>
  )
}
