import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { SessionAccess } from '../shared/api';
import { useFormValidation } from '../shared/useFormValidation';
import { isHttpUrl, submitApplication } from './api';
import { useApplicationAction } from './useApplicationAction';

function applicationValues(form: HTMLFormElement) {
  const data = new FormData(form);
  return {
    letter: String(data.get('cover_letter') ?? '').trim(),
    resume: String(data.get('resume_url') ?? '').trim(),
  };
}

function applicationErrors(form: HTMLFormElement) {
  const { letter, resume } = applicationValues(form);
  const length = Array.from(letter).length;
  return {
    letter: length < 20 || length > 1000 ? 'Your cover letter must contain 20–1,000 characters.' : undefined,
    resume: resume && !isHttpUrl(resume) ? 'Enter an absolute HTTP or HTTPS résumé URL.' : undefined,
  };
}

export function ApplicationForm({ jobId, access }: { jobId: number; access: SessionAccess }) {
  const navigate = useNavigate();
  const action = useApplicationAction(access.logout);
  const validation = useFormValidation(applicationErrors);
  const errors = validation.errors;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (action.pending) return;
    if (!validation.check(event.currentTarget)) {
      action.setError('');
      return;
    }
    const { letter, resume } = applicationValues(event.currentTarget);
    void action.run(signal => submitApplication(jobId, letter, resume || null, access.token, signal),
      () => navigate('/me/applications', { state: { submitted: true } }));
  }

  return <section className="panel apply-panel" aria-labelledby="apply-heading">
    <h2 id="apply-heading">Apply for this job</h2>
    <form className="form-stack" noValidate ref={validation.formRef} onSubmit={submit} onChange={validation.recheck}>
      <div className="field"><label htmlFor="cover-letter">Cover letter</label>
        <textarea id="cover-letter" name="cover_letter" rows={6} required aria-invalid={errors?.letter ? true : undefined}
          aria-describedby={errors?.letter ? 'letter-error' : 'letter-hint'} />
        {errors?.letter ? <p id="letter-error" role="alert" className="form-error">{errors.letter}</p> :
          <small id="letter-hint">Use 20–1,000 characters.</small>}</div>
      <div className="field"><label htmlFor="resume-url">Résumé URL (optional)</label>
        <input id="resume-url" name="resume_url" type="url" aria-invalid={errors?.resume ? true : undefined}
          aria-describedby={errors?.resume ? 'resume-error' : 'resume-hint'} />
        {errors?.resume ? <p id="resume-error" role="alert" className="form-error">{errors.resume}</p> :
          <small id="resume-hint">Link to your résumé using HTTP or HTTPS.</small>}</div>
      {action.error && <p role="alert" className="form-error">{action.error}</p>}
      <div className="form-actions"><button disabled={action.pending}>{action.pending ? 'Submitting…' : 'Submit application'}</button>
        <Link to="/me/applications">My applications</Link></div>
    </form>
  </section>;
}
