import { useState, type FormEvent } from 'react'
import { useOutletContext } from 'react-router-dom'
import type { RoleAccess } from '../accounts/RoleArea'
import { RecordDate, StatusLabel } from '../shared/RecordMeta'
import { useMutation } from '../shared/useResource'
import {
  applicationRequest,
  isResumeUrl,
  statuses,
  type Applicant,
  type Application,
  type Status,
} from './api'

export function ApplicantCard({ applicant, saved }: { applicant: Applicant; saved: () => void }) {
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
      <p className="submitted-date">
        Submitted <RecordDate value={applicant.created_at} />
      </p>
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
