import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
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
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const letter = event.currentTarget.elements.namedItem('cover_letter') as HTMLTextAreaElement
    const resume = event.currentTarget.elements.namedItem('resume_url') as HTMLInputElement
    const cover_letter = letter.value.trim()
    const resume_url = resume.value.trim() || null
    if (Array.from(cover_letter).length < 20 || Array.from(cover_letter).length > 1000) {
      letter.setCustomValidity('Enter a cover letter of 20 to 1,000 characters.')
      letter.reportValidity()
      return
    }
    if (resume_url && !isResumeUrl(resume_url)) {
      resume.setCustomValidity('Use a complete HTTP or HTTPS URL.')
      resume.reportValidity()
      return
    }
    void mutation.save(`/jobs/${jobId}/applications`, 'POST', { cover_letter, resume_url }, () => {
      navigate('/me/applications', { state: { submitted: true } })
    })
  }
  return (
    <section className="application-form" aria-labelledby="apply-heading">
      <h2 id="apply-heading">Apply for this job</h2>
      <form onSubmit={submit} aria-busy={mutation.busy}>
        <div className="field">
          <label htmlFor="cover-letter">Cover letter</label>
          <textarea
            id="cover-letter"
            name="cover_letter"
            required
            rows={6}
            minLength={20}
            maxLength={1000}
            aria-describedby="letter-hint"
            onInput={(e) => e.currentTarget.setCustomValidity('')}
          />
          <small id="letter-hint">20 to 1,000 characters</small>
        </div>
        <div className="field">
          <label htmlFor="resume-url">Résumé URL (optional)</label>
          <input
            id="resume-url"
            name="resume_url"
            type="url"
            aria-describedby="resume-hint"
            onInput={(e) => e.currentTarget.setCustomValidity('')}
          />
          <small id="resume-hint">Use a complete HTTP or HTTPS link.</small>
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
