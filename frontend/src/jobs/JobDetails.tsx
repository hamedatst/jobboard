import { useEffect } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import type { Job } from './api'
import { JobMeta, LoadError, PostedDate } from './components'
import { useJobs } from './useJobs'

export function JobDetails({ token, logout }: { token: string | null; logout: () => void }) {
  const { id } = useParams()
  const { state } = useLocation()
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
        <Link to={{ pathname: '/jobs', search: state?.search ?? '' }}>Back to jobs</Link>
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
        </>
      )}
    </article>
  )
}
