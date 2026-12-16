import { useState } from 'react'
import {
  Link,
  Navigate,
  Outlet,
  useLocation,
  useOutletContext,
  useSearchParams,
} from 'react-router-dom'
import type { Session } from '../accounts/useSession'
import type { JobPage } from './api'
import { JobMeta, LoadError, Pagination } from './components'
import { useJobMutation, useJobs } from './useJobs'

export type EmployerAccess = { token: string; owner: string; logout: () => void }

export function EmployerArea({ session }: { session: Session }) {
  if (!session.token) return <Navigate to="/login" replace />
  if (session.lookup.status === 'checking') return <p role="status">Loading account…</p>
  if (session.lookup.status === 'unavailable')
    return <LoadError message="Your account could not be loaded." retry={session.retry} />
  if (session.lookup.status !== 'ready' || session.lookup.user.role !== 'Employer') {
    return (
      <section>
        <h1>Employer access required</h1>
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
          owner: session.lookup.user.id,
          logout: session.logout,
        } satisfies EmployerAccess
      }
    />
  )
}

export function EmployerJobs() {
  const { token, logout } = useOutletContext<EmployerAccess>()
  const [params] = useSearchParams()
  const { state } = useLocation()
  const [notice, setNotice] = useState<string>(state?.notice ?? '')
  const [confirmId, setConfirmId] = useState('')
  const mutation = useJobMutation(token, logout)
  const { result, reload } = useJobs<JobPage>(`/employer/jobs?${params}`, token, logout)
  return (
    <section className="jobs-page">
      <div className="page-heading">
        <h1>My job postings</h1>
        <Link className="button-link" to="new">
          Create job
        </Link>
      </div>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {mutation.error && (
        <p className="form-error" role="alert">
          {mutation.error}
        </p>
      )}
      {result.state === 'loading' && <p role="status">Loading your postings…</p>}
      {result.state === 'error' && <LoadError message={result.message} retry={reload} />}
      {result.state === 'ready' && (
        <>
          {result.data.items.length === 0 && (
            <p className="job-message">
              {result.data.total ? 'No postings on this page.' : 'You have no job postings yet.'}
            </p>
          )}
          <ul className="job-list">
            {result.data.items.map((job) => (
              <li className="job-card" key={job.id}>
                <div className="list-heading">
                  <p className="company">{job.company_name}</p>
                  <span className={`job-status ${job.status.toLowerCase()}`}>{job.status}</span>
                </div>
                <h2>
                  <Link to={`/jobs/${job.id}`} state={{ fromEmployer: true }}>
                    {job.title}
                  </Link>
                </h2>
                <JobMeta job={job} />
                <div className="job-actions">
                  <Link to={`${job.id}/edit`}>
                    Edit job<span className="sr-only"> {job.title}</span>
                  </Link>
                  {job.status === 'Published' &&
                    (confirmId === job.id ? (
                      <>
                        <span>Remove this job from public search?</span>
                        <button
                          disabled={mutation.busy}
                          onClick={() =>
                            mutation.save(`/jobs/${job.id}`, 'PATCH', { status: 'Closed' }, () => {
                              setConfirmId('')
                              setNotice(`Closed “${job.title}”.`)
                              reload()
                            })
                          }
                        >
                          {mutation.busy ? 'Closing…' : 'Confirm closure'}
                        </button>
                        <button
                          className="secondary"
                          disabled={mutation.busy}
                          onClick={() => setConfirmId('')}
                        >
                          Keep published
                        </button>
                      </>
                    ) : (
                      <button
                        className="secondary"
                        disabled={mutation.busy}
                        onClick={() => {
                          setConfirmId(job.id)
                          setNotice('')
                        }}
                      >
                        Close job<span className="sr-only"> {job.title}</span>
                      </button>
                    ))}
                </div>
              </li>
            ))}
          </ul>
          <Pagination data={result.data} params={params} />
        </>
      )}
    </section>
  )
}
