import { LoadError, LoadingMessage } from '../shared/Feedback'
import { Pagination } from '../shared/Pagination'
import { StatusLabel } from '../shared/RecordMeta'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useOutletContext, useSearchParams } from 'react-router-dom'
import type { RoleAccess } from '../accounts/RoleArea'
import { CloseJobAction } from './CloseJobAction'
import type { JobPage } from './api'
import { CompanyName, JobMeta } from './components'
import { useJobMutation, useJobs } from './useJobs'

export function EmployerJobs() {
  const { token, logout } = useOutletContext<RoleAccess>()
  const [params] = useSearchParams()
  const { state } = useLocation()
  const [notice, setNotice] = useState<string>(state?.notice ?? '')
  const noticeRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (notice) noticeRef.current?.focus()
  }, [notice])
  const [confirmId, setConfirmId] = useState('')
  const mutation = useJobMutation(token, logout)
  const { result, reload } = useJobs<JobPage>(`/employer/jobs?${params}`, token, logout)
  return (
    <section className="jobs-page dashboard">
      <div className="page-heading">
        <h1>My job postings</h1>
        <Link className="button-link" to="new">
          Create job
        </Link>
      </div>
      {notice && (
        <p ref={noticeRef} tabIndex={-1} className="notice" role="status">
          {notice}
        </p>
      )}
      {mutation.error && (
        <p className="form-error" role="alert">
          {mutation.error}
        </p>
      )}
      {result.state === 'loading' && <LoadingMessage>Loading your postings…</LoadingMessage>}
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
                  <CompanyName name={job.company_name} />
                  <StatusLabel status={job.status} />
                </div>
                <h2>
                  <Link to={`/jobs/${job.id}`} state={{ fromEmployer: true }}>
                    {job.title}
                  </Link>
                </h2>
                <JobMeta job={job} />
                <div className="job-actions">
                  <Link to={`${job.id}/applications`}>
                    View applicants<span className="sr-only"> for {job.title}</span>
                  </Link>
                  <Link to={`${job.id}/edit`}>
                    Edit job<span className="sr-only"> {job.title}</span>
                  </Link>
                  {job.status === 'Published' && (
                    <CloseJobAction
                      title={job.title}
                      confirming={confirmId === job.id}
                      busy={mutation.busy}
                      onOpen={() => {
                        setConfirmId(job.id)
                        setNotice('')
                      }}
                      onCancel={() => setConfirmId('')}
                      onConfirm={() =>
                        mutation.save(`/jobs/${job.id}`, 'PATCH', { status: 'Closed' }, () => {
                          setConfirmId('')
                          setNotice(`Closed “${job.title}”.`)
                          reload()
                        })
                      }
                    />
                  )}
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
