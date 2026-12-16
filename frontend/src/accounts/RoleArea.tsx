import { Link, Navigate, Outlet } from 'react-router-dom'
import { LoadError } from '../shared/ListControls'
import type { Role } from './api'
import type { Session } from './useSession'

export type RoleAccess = { token: string; userId: string; logout: () => void }

export function RoleArea({ session, role }: { session: Session; role: Role }) {
  if (!session.token) return <Navigate to="/login" replace />
  if (session.lookup.status === 'checking') return <p role="status">Loading account…</p>
  if (session.lookup.status === 'unavailable')
    return <LoadError message="Your account could not be loaded." retry={session.retry} />
  if (session.lookup.status !== 'ready' || session.lookup.user.role !== role) {
    return (
      <section>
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
