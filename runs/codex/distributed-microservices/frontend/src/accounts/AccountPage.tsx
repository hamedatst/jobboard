import { LoadingMessage } from '../shared/Feedback'
import { Link, Navigate } from 'react-router-dom'
import type { Session } from './useSession'

export function AccountPage({ session }: { session: Session }) {
  if (!session.signedIn) return <Navigate to="/login" replace />
  return (
    <section className="panel account-panel" aria-labelledby="account-heading">
      <h1 id="account-heading">My account</h1>
      {session.lookup.status === 'ready' && (
        <dl className="account-details">
          <dt>Email address</dt>
          <dd>{session.lookup.user.email}</dd>
          <dt>Account type</dt>
          <dd>{session.lookup.user.role}</dd>
        </dl>
      )}
      {session.lookup.status === 'checking' && (
        <LoadingMessage>Loading your account…</LoadingMessage>
      )}
      {session.lookup.status === 'unavailable' && (
        <div className="lookup-error">
          <p role="alert">Your account could not be loaded.</p>
          <button type="button" onClick={session.retry}>
            Try again
          </button>
        </div>
      )}
      <div className="account-actions">
        {session.lookup.status === 'ready' &&
          (session.lookup.user.role === 'Employer' ? (
            <Link className="button-link" to="/employer/jobs">
              Manage job postings
            </Link>
          ) : (
            <Link className="button-link" to="/me/applications">
              Track applications
            </Link>
          ))}
        <button className="secondary logout" type="button" onClick={session.logout}>
          Log out
        </button>
      </div>
    </section>
  )
}
