import { LoadError, LoadingMessage } from '../shared/Feedback'
import { type FormEvent } from 'react'
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { employmentTypes, workModes, type Job } from './api'
import type { RoleAccess } from '../accounts/RoleArea'
import { useJobMutation, useJobs } from './useJobs'

const textFields = [
  { name: 'title', label: 'Job title', min: 3, max: 120 },
  { name: 'company_name', label: 'Company name', min: 2, max: 100 },
  { name: 'location', label: 'Location', min: 2, max: 100 },
  { name: 'description', label: 'Job description', min: 30, max: 5000 },
] as const

function JobForm({ access, job }: { access: RoleAccess; job?: Job }) {
  const navigate = useNavigate()
  const mutation = useJobMutation(access.token, access.logout)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values: Record<string, string> = {}
    const data = new FormData(form)
    for (const { name, min, max, label } of textFields) {
      const value = String(data.get(name) ?? '').trim()
      if (Array.from(value).length < min || Array.from(value).length > max) {
        const input = form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement
        input.setCustomValidity(`${label} must contain ${min} to ${max} characters.`)
        input.reportValidity()
        return
      }
      if (value !== job?.[name]) values[name] = value
    }
    for (const field of ['work_mode', 'employment_type'] as const) {
      const value = String(data.get(field))
      if (value !== job?.[field]) values[field] = value
    }
    if (job && Object.keys(values).length === 0) {
      navigate('/employer/jobs')
      return
    }
    void mutation.save(job ? `/jobs/${job.id}` : '/jobs', job ? 'PATCH' : 'POST', values, () => {
      navigate('/employer/jobs', {
        state: { notice: job ? 'Job posting updated.' : 'Job published.' },
      })
    })
  }

  return (
    <form className="posting-form" onSubmit={submit} aria-busy={mutation.busy}>
      {textFields.map(({ name, label, min, max }) => {
        const props = {
          name,
          id: name,
          required: true,
          minLength: min,
          maxLength: max,
          defaultValue: job?.[name],
          onInput: (event: FormEvent<HTMLInputElement | HTMLTextAreaElement>) =>
            event.currentTarget.setCustomValidity(''),
        }
        return (
          <div className={`field field-${name}`} key={name}>
            <label htmlFor={name}>{label}</label>
            {name === 'description' ? (
              <>
                <textarea {...props} rows={7} aria-describedby="description-help" />
                <small id="description-help">30 to 5,000 characters</small>
              </>
            ) : (
              <input {...props} />
            )}
          </div>
        )
      })}
      <label className="field">
        Work mode
        <select name="work_mode" required defaultValue={job?.work_mode ?? ''}>
          <option value="" disabled>
            Select work mode
          </option>
          {workModes.map((mode) => (
            <option key={mode}>{mode}</option>
          ))}
        </select>
      </label>
      <label className="field">
        Employment type
        <select name="employment_type" required defaultValue={job?.employment_type ?? ''}>
          <option value="" disabled>
            Select employment type
          </option>
          {employmentTypes.map((type) => (
            <option key={type}>{type}</option>
          ))}
        </select>
      </label>
      {mutation.error && (
        <p className="form-error" role="alert">
          {mutation.error}
        </p>
      )}
      <div className="job-actions">
        <button disabled={mutation.busy}>
          {mutation.busy ? 'Saving…' : job ? 'Save changes' : 'Publish job'}
        </button>
        <Link to="/employer/jobs">Cancel</Link>
      </div>
    </form>
  )
}

function EditExisting({ id, access }: { id: string; access: RoleAccess }) {
  const { result, reload } = useJobs<Job>(
    `/jobs/${encodeURIComponent(id)}`,
    access.token,
    access.logout,
  )
  if (result.state === 'loading') return <LoadingMessage>Loading posting…</LoadingMessage>
  if (result.state === 'error') return <LoadError message={result.message} retry={reload} />
  if (result.data.employer_id !== access.userId)
    return <p role="alert">This posting belongs to another employer.</p>
  return <JobForm access={access} job={result.data} />
}

export function JobEditor() {
  const access = useOutletContext<RoleAccess>()
  const { id } = useParams()
  return (
    <section className="job-editor">
      <Link to="/employer/jobs">Back to my job postings</Link>
      <h1>{id ? 'Edit job' : 'Create job'}</h1>
      {id ? <EditExisting key={id} id={id} access={access} /> : <JobForm access={access} />}
    </section>
  )
}
