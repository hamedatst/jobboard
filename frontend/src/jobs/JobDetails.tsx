import { LoadError, LoadingMessage } from '../shared/Feedback'
import { RecordDate, StatusLabel } from '../shared/RecordMeta'
import { useEffect } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import type { Job } from './api'
import { CompanyName, JobMeta } from './components'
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
      {result.state === 'loading' && <LoadingMessage>Loading posting…</LoadingMessage>}
      {result.state === 'error' && <LoadError message={result.message} retry={reload} />}
      {result.state === 'ready' && (
        <>
          <div className="detail-summary">
            <CompanyName name={result.data.company_name} />
            <h1>{result.data.title}</h1>
            {result.data.status === 'Closed' && <StatusLabel status="Closed" />}
            <JobMeta job={result.data} />
            <p>
              Posted <RecordDate value={result.data.created_at} />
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
            <LoadingMessage>Loading your account…</LoadingMessage>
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
