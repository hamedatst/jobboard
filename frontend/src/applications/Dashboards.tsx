import { LoadError, LoadingMessage } from '../shared/Feedback'
import { Pagination, type Page } from '../shared/Pagination'
import { useState } from 'react'
import { Link, useLocation, useOutletContext, useParams, useSearchParams } from 'react-router-dom'
import type { RoleAccess } from '../accounts/RoleArea'
import { useResource } from '../shared/useResource'
import { RecordDate, StatusLabel } from '../shared/RecordMeta'
import { ApplicantCard } from './ApplicantCard'
import { applicationRequest, type Applicant, type TrackedApplication } from './api'

function SubmissionDate({ date }: { date: string }) {
  return (
    <p className="submitted-date">
      Submitted <RecordDate value={date} />
    </p>
  )
}

export function CandidateDashboard() {
  const { token, logout } = useOutletContext<RoleAccess>()
  const [params] = useSearchParams()
  const { state } = useLocation()
  const { result, reload } = useResource<Page<TrackedApplication>>(
    applicationRequest,
    `/me/applications?${params}`,
    token,
    logout,
  )
  return (
    <section className="jobs-page dashboard">
      <h1>My applications</h1>
      {state?.submitted && (
        <p className="notice" role="status">
          Application submitted.
        </p>
      )}
      {result.state === 'loading' && <LoadingMessage>Loading your applications…</LoadingMessage>}
      {result.state === 'error' && <LoadError message={result.message} retry={reload} />}
      {result.state === 'ready' && (
        <>
          {!result.data.items.length && (
            <div className="job-message">
              <p>
                {result.data.total
                  ? 'No applications on this page.'
                  : 'You have not submitted any applications yet.'}
              </p>
              <Link to="/jobs">Find a job</Link>
            </div>
          )}
          <ul className="job-list">
            {result.data.items.map((application) => (
              <li className="job-card" key={application.id}>
                <div className="list-heading">
                  <h2>{application.job_title}</h2>
                  <StatusLabel status={application.status} />
                </div>
                <SubmissionDate date={application.created_at} />
              </li>
            ))}
          </ul>
          <Pagination data={result.data} params={params} label="Application pages" />
        </>
      )}
    </section>
  )
}

export function ApplicantsPage() {
  const { token, logout } = useOutletContext<RoleAccess>()
  const { id } = useParams()
  const [params] = useSearchParams()
  const [notice, setNotice] = useState('')
  const { result, reload } = useResource<Page<Applicant> & { job_title: string }>(
    applicationRequest,
    `/jobs/${encodeURIComponent(id ?? '')}/applications?${params}`,
    token,
    logout,
  )
  return (
    <section className="jobs-page review-page">
      <Link to="/employer/jobs">Back to my job postings</Link>
      <h1>Applicants</h1>
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {result.state === 'loading' && <LoadingMessage>Loading applicants…</LoadingMessage>}
      {result.state === 'error' && <LoadError message={result.message} retry={reload} />}
      {result.state === 'ready' && (
        <>
          <div className="list-heading">
            <h2>{result.data.job_title}</h2>
            <span>
              {result.data.total} {result.data.total === 1 ? 'application' : 'applications'}
            </span>
          </div>
          {!result.data.items.length && (
            <p className="job-message">
              {result.data.total
                ? 'No applicants on this page.'
                : 'There are no applications for this job yet.'}
            </p>
          )}
          <ul className="job-list">
            {result.data.items.map((applicant) => (
              <ApplicantCard
                key={applicant.id}
                applicant={applicant}
                saved={() => {
                  setNotice(`Status updated for ${applicant.candidate_email}.`)
                }}
              />
            ))}
          </ul>
          <Pagination data={result.data} params={params} label="Applicant pages" />
        </>
      )}
    </section>
  )
}
