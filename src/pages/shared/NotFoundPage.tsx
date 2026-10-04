import { Link } from 'react-router-dom'

// Route: /404 (SRS §4.1). Serves all three surfaces (REQ-FUNC-AUTH.3/.6, REQ-FUNC-PORTAL.10).
// Client-side role checks are UX only, never security. Authorization is enforced by the backend.
export default function NotFoundPage() {
  return (
    <main>
      <h1>404 Not Found</h1>
      <p>This page does not exist.</p>
      <Link to="/login">Back to login</Link>
    </main>
  )
}
