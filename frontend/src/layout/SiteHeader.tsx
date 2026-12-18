import { Link, NavLink } from 'react-router-dom'
import type { Session } from '../accounts/useSession'

export function SiteHeader({ session }: { session: Session }) {
  const role = session.lookup.status === 'ready' ? session.lookup.user.role : null
  return (
    <header className="site-header">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <div className="container masthead">
        <Link className="brand" to="/">
          <span aria-hidden="true" className="brand-mark" />
          JobBoard
        </Link>
        <nav className="work-nav" aria-label="Main navigation">
          <NavLink to="/jobs">Find a job</NavLink>
          {role === 'Employer' && <NavLink to="/employer/jobs">My job postings</NavLink>}
          {role === 'Candidate' && <NavLink to="/me/applications">My applications</NavLink>}
          <NavLink to="/status">Service status</NavLink>
        </nav>
        <nav className="account-nav" aria-label="Account navigation">
          {session.signedIn ? (
            <NavLink className="nav-action" to="/account">
              My account
            </NavLink>
          ) : (
            <>
              <NavLink to="/login">Log in</NavLink>
              <NavLink className="nav-action" to="/register">
                Register
              </NavLink>
            </>
          )}
        </nav>
      </div>
    </header>
  )
}
