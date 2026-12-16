import { useState, type FormEvent } from 'react'
import { Link, useLocation, useOutletContext, useParams, useSearchParams } from 'react-router-dom'
import type { RoleAccess } from '../accounts/RoleArea'
import { LoadError, Pagination } from '../shared/ListControls'
import { useMutation, useResource } from '../shared/useResource'
import {
  applicationRequest,
  isResumeUrl,
  statuses,
  type Applicant,
  type Application,
  type Page,
  type Status,
  type TrackedApplication,
} from './api'

function SubmissionDate({ date }: { date: string }) {
  return (
    <p className="submitted-date">
      Submitted{' '}
      <time dateTime={date}>
        {new Date(date).toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        })}
      </time>
    </p>
  )
}

function StatusLabel({ status }: { status: Status }) {
  return <span className={`review-status ${status.toLowerCase()}`}>{status}</span>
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
    <section className="jobs-page">
      <h1>My applications</h1>
      {state?.submitted && (
        <p className="notice" role="status">
          Application submitted.
        </p>
      )}
      {result.state === 'loading' && <p role="status">Loading your applications…</p>}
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

function ApplicantCard({ applicant, saved }: { applicant: Applicant; saved: () => void }) {
  const { token, logout } = useOutletContext<RoleAccess>()
  const [savedStatus, setSavedStatus] = useState<Status>(applicant.status)
  const [status, setStatus] = useState<Status>(applicant.status)
  const mutation = useMutation(applicationRequest, token, logout)
  function update(event: FormEvent) {
    event.preventDefault()
    void mutation.save<Application>(
      `/applications/${applicant.id}/status`,
      'PATCH',
      { status },
      (updated) => {
        setSavedStatus(updated.status)
        setStatus(updated.status)
        saved()
      },
    )
  }
  return (
    <li className="job-card applicant-card">
      <div className="list-heading">
        <h3>{applicant.candidate_email}</h3>
        <StatusLabel status={savedStatus} />
      </div>
      <SubmissionDate date={applicant.created_at} />
      <h4>Cover letter</h4>
      <p className="description">{applicant.cover_letter}</p>
      {applicant.resume_url && isResumeUrl(applicant.resume_url) && (
        <p>
          <a href={applicant.resume_url} rel="noreferrer">
            View résumé<span className="sr-only"> for {applicant.candidate_email}</span>
          </a>
        </p>
      )}
      <form className="review-form" onSubmit={update} aria-busy={mutation.busy}>
        <label className="field">
          Application status<span className="sr-only"> for {applicant.candidate_email}</span>
          <select
            value={status}
            disabled={mutation.busy}
            onChange={(event) => setStatus(event.target.value as Status)}
          >
            {statuses.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>
        <button disabled={mutation.busy || status === savedStatus}>
          {mutation.busy ? 'Updating…' : 'Update status'}
          <span className="sr-only"> for {applicant.candidate_email}</span>
        </button>
        {mutation.error && (
          <p role="alert" className="form-error">
            {mutation.error}
          </p>
        )}
      </form>
    </li>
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
    <section className="jobs-page">
      <Link to="/employer/jobs">Back to my job postings</Link>
      <h1>Applicants</h1>
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {result.state === 'loading' && <p role="status">Loading applicants…</p>}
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
