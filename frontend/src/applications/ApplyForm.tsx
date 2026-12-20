import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useFieldValidation } from '../shared/useFieldValidation'
import { useMutation } from '../shared/useResource'
import { applicationRequest, isResumeUrl } from './api'

export function ApplyForm({
  jobId,
  token,
  logout,
}: {
  jobId: string
  token: string
  logout: () => void
}) {
  const navigate = useNavigate()
  const mutation = useMutation(applicationRequest, token, logout)
  const validation = useFieldValidation(field => {
    const value = field.value.trim()
    if (field.name === 'cover_letter') {
      const length = Array.from(value).length
      if (length < 20 || length > 1000) return 'Enter a cover letter of 20 to 1,000 characters.'
    }
    if (field.name === 'resume_url' && value && !isResumeUrl(value))
      return 'Use a complete HTTP or HTTPS URL.'
    return ''
  })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!validation.validate(event.currentTarget)) return
    const letter = event.currentTarget.elements.namedItem('cover_letter') as HTMLTextAreaElement
    const resume = event.currentTarget.elements.namedItem('resume_url') as HTMLInputElement
    const cover_letter = letter.value.trim()
    const resume_url = resume.value.trim() || null
    void mutation.save(`/jobs/${jobId}/applications`, 'POST', { cover_letter, resume_url }, () => {
      navigate('/me/applications', { state: { submitted: true } })
    })
  }
  return (
    <section className="application-form" aria-labelledby="apply-heading">
      <h2 id="apply-heading">Apply for this job</h2>
      <form noValidate onSubmit={submit} aria-busy={mutation.busy}>
        <div className="field">
          <label htmlFor="cover-letter">Cover letter</label>
          <textarea
            {...validation.fieldProps('cover-letter', 'letter-hint')}
            name="cover_letter"
            required
            rows={6}
            minLength={20}
            maxLength={1000}
          />
          <small id="letter-hint">20 to 1,000 characters</small>
          {validation.errorFor('cover-letter')}
        </div>
        <div className="field">
          <label htmlFor="resume-url">Résumé URL (optional)</label>
          <input
            {...validation.fieldProps('resume-url', 'resume-hint')}
            name="resume_url"
            type="url"
          />
          <small id="resume-hint">Use a complete HTTP or HTTPS link.</small>
          {validation.errorFor('resume-url')}
        </div>
        {mutation.error && (
          <p className="form-error" role="alert">
            {mutation.error}
          </p>
        )}
        <button disabled={mutation.busy}>
          {mutation.busy ? 'Submitting…' : 'Submit application'}
        </button>
      </form>
    </section>
  )
}
