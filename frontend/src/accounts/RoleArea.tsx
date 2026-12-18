import { LoadError, LoadingMessage } from '../shared/Feedback'
import { Link, Navigate, Outlet } from 'react-router-dom'
import type { Role } from './api'
import type { Session } from './useSession'

export type RoleAccess = { token: string; userId: string; logout: () => void }

export function RoleArea({ session, role }: { session: Session; role: Role }) {
  if (!session.token) return <Navigate to="/login" replace />
  if (session.lookup.status !== 'ready') {
    return (
      <section className="panel account-panel">
        <h1>Account access</h1>
        {session.lookup.status === 'checking' ? (
          <LoadingMessage>Loading account…</LoadingMessage>
        ) : (
          <LoadError message="Your account could not be loaded." retry={session.retry} />
        )}
      </section>
    )
  }
  if (session.lookup.user.role !== role) {
    return (
      <section className="panel account-panel">
        <h1>{role} access required</h1>
        <p>
          <Link to="/jobs">Browse jobs</Link>
        </p>
      </section>
    )
  }
  return (
    <Outlet
      context={
        {
          token: session.token,
          userId: session.lookup.user.id,
          logout: session.logout,
        } satisfies RoleAccess
      }
    />
  )
}
