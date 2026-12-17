import { useEffect } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import type { Job } from './api'
import { LoadError } from '../shared/ListControls'
import { JobMeta, PostedDate } from './components'
import { useJobs } from './useJobs'

import type { Session } from '../accounts/useSession'
import { ApplyForm } from '../applications/ApplyForm'

export function JobDetails({ session }: { session: Session }) {
  const { token, logout } = session
  const { id } = useParams()
  const { state } = useLocation()
  const search = typeof state?.search === 'string' ? state.search : ''
  const { result, reload } = useJobs<Job>(`/jobs/${encodeURIComponent(id ?? '')}`, token, logout)
  const title = result.state === 'ready' ? result.data.title : 'Job details'
  useEffect(() => {
    document.title = `${title} · JobBoard`
  }, [title])
  return (
    <article className="job-detail">
      {state?.fromEmployer ? (
        <Link to="/employer/jobs">Back to my job postings</Link>
      ) : (
        <Link to={{ pathname: '/jobs', search }}>Back to jobs</Link>
      )}
      {result.state !== 'ready' && <h1>Job details</h1>}
      {result.state === 'loading' && <p role="status">Loading posting…</p>}
      {result.state === 'error' && <LoadError message={result.message} retry={reload} />}
      {result.state === 'ready' && (
        <>
          <div className="detail-summary">
            <p className="company">{result.data.company_name}</p>
            <h1>{result.data.title}</h1>
            {result.data.status === 'Closed' && <p className="job-status">Closed</p>}
            <JobMeta job={result.data} />
            <p>
              Posted <PostedDate job={result.data} />
            </p>
          </div>
          <h2>Job description</h2>
          <p className="description">{result.data.description}</p>
          {result.data.status === 'Published' && !session.signedIn && (
            <p className="apply-action">
              <Link className="button-link" to="/login" state={{ jobId: result.data.id, search }}>
                Log in to apply
              </Link>
            </p>
          )}
          {result.data.status === 'Published' && token && session.lookup.status === 'checking' && (
            <p role="status">Loading your account…</p>
          )}
          {result.data.status === 'Published' &&
            token &&
            session.lookup.status === 'unavailable' && (
              <LoadError message="Your account could not be loaded." retry={session.retry} />
            )}
          {result.data.status === 'Published' &&
            token &&
            session.lookup.status === 'ready' &&
            session.lookup.user.role === 'Candidate' && (
              <ApplyForm
                key={result.data.id}
                jobId={result.data.id}
                token={token}
                logout={logout}
              />
            )}
        </>
      )}
    </article>
  )
}
