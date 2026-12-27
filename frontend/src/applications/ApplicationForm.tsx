import { type FormEvent, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { type SessionAccess } from '../shared/api';
import { isHttpUrl, submitApplication } from './api';
import { useApplicationAction } from './useApplicationAction';

export function ApplicationForm({ jobId, access }: { jobId: number; access: SessionAccess }) {
  const navigate = useNavigate();
  const action = useApplicationAction(access.logout);
  const letter = useRef<HTMLTextAreaElement>(null);
  const resume = useRef<HTMLInputElement>(null);
  const [invalidField, setInvalidField] = useState<'letter' | 'resume'>();

  function clearValidation() {
    setInvalidField(undefined);
    action.setError('');
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const text = letter.current?.value.trim() ?? '';
    const url = resume.current?.value.trim();
    const length = Array.from(text).length;
    if (length < 20 || length > 1000) {
      setInvalidField('letter');
      action.setError('Your cover letter must contain 20–1,000 characters.');
      letter.current?.focus();
      return;
    }
    if (url && !isHttpUrl(url)) {
      setInvalidField('resume');
      action.setError('Enter an absolute HTTP or HTTPS résumé URL.');
      resume.current?.focus();
      return;
    }
    setInvalidField(undefined);
    void action.run(signal => submitApplication(jobId, text, url || null, access.token, signal),
      () => navigate('/me/applications', { state: { submitted: true } }));
  }

  return <section className="panel apply-panel" aria-labelledby="apply-heading">
    <h2 id="apply-heading">Apply for this job</h2>
    <form className="form-stack" onSubmit={submit}>
      <div className="field"><label htmlFor="cover-letter">Cover letter</label>
        <textarea id="cover-letter" ref={letter} rows={6} required aria-invalid={invalidField === 'letter' || undefined}
          aria-describedby={invalidField === 'letter' ? 'letter-error' : 'letter-hint'}
          onChange={invalidField === 'letter' ? clearValidation : undefined} />
        {invalidField === 'letter' ? <p id="letter-error" role="alert" className="form-error">{action.error}</p> :
          <small id="letter-hint">Use 20–1,000 characters.</small>}</div>
      <div className="field"><label htmlFor="resume-url">Résumé URL (optional)</label>
        <input id="resume-url" ref={resume} type="url" aria-invalid={invalidField === 'resume' || undefined}
          aria-describedby={invalidField === 'resume' ? 'resume-error' : 'resume-hint'}
          onChange={invalidField === 'resume' ? clearValidation : undefined} />
        {invalidField === 'resume' ? <p id="resume-error" role="alert" className="form-error">{action.error}</p> :
          <small id="resume-hint">Link to your résumé using HTTP or HTTPS.</small>}</div>
      {action.error && !invalidField && <p role="alert" className="form-error">{action.error}</p>}
      <div className="form-actions"><button disabled={action.pending}>{action.pending ? 'Submitting…' : 'Submit application'}</button>
        <Link to="/me/applications">My applications</Link></div>
    </form>
  </section>;
}
