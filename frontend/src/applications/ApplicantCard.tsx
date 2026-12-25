import { type FormEvent, useState } from 'react';
import { type SessionAccess } from '../shared/api';
import { type Applicant, statuses, updateStatus } from './api';
import { useApplicationAction } from './useApplicationAction';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
export function SubmittedDate({ date }: { date: string }) {
  return <p className="submission-date">Submitted <time dateTime={date}>{dateFormat.format(new Date(date))}</time></p>;
}

export function ApplicantCard({ applicant, access }: { applicant: Applicant; access: SessionAccess }) {
  const [saved, setSaved] = useState(applicant.status);
  const [selected, setSelected] = useState(applicant.status);
  const [notice, setNotice] = useState('');
  const action = useApplicationAction(access.logout);

  function save(event: FormEvent) {
    event.preventDefault();
    setNotice('');
    void action.run(signal => updateStatus(applicant.id, selected, access.token, signal), result => {
      setSaved(result.status);
      setSelected(result.status);
      setNotice('Status updated to ' + result.status + '.');
    });
  }

  return <article className="panel applicant-card" aria-label={applicant.candidate_email}>
    <div className="card-top"><h3>{applicant.candidate_email}</h3><span className="job-status">{saved}</span></div>
    <SubmittedDate date={applicant.created_at} />
    <h4>Cover letter</h4><p className="description">{applicant.cover_letter}</p>
    {applicant.resume_url && <a href={applicant.resume_url} target="_blank" rel="noopener noreferrer">Open résumé (new tab)</a>}
    <form className="review-form" onSubmit={save} aria-label={'Review ' + applicant.candidate_email}>
      <label className="field">Application status<select value={selected} disabled={action.pending} onChange={event => {
        const status = statuses.find(item => item === event.target.value);
        if (status) { setSelected(status); setNotice(''); action.setError(''); }
      }}>{statuses.map(status => <option key={status}>{status}</option>)}</select></label>
      <button disabled={action.pending || selected === saved}>{action.pending ? 'Saving…' : 'Save status'}</button>
    </form>
    {notice && <p className="notice" role="status">{notice}</p>}
    {action.error && <p className="form-error" role="alert">{action.error}</p>}
  </article>;
}
