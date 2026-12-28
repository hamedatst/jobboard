import { useNavigationState } from '../shared/useNavigationState';
import { LoadState } from '../shared/LoadState';
import { type SessionAccess, ApiError, errorMessage } from '../shared/api';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { type Job, type JobFields, employmentTypes,
  loadJob, saveJob, workModes } from './api';
import { useResource } from '../shared/useResource';

const textFields = [
  { name: 'title', label: 'Job title', min: 3, max: 120 },
  { name: 'company_name', label: 'Company name', min: 2, max: 100 },
  { name: 'location', label: 'Location', min: 2, max: 100 },
  { name: 'description', label: 'Job description', min: 30, max: 5000 },
] as const;

export function EditJob() {
  const { id } = useParams();
  const access = useOutletContext<SessionAccess>();
  const result = useResource('/employer/jobs/' + encodeURIComponent(id ?? ''), loadJob, access);
  return result.data ? <JobForm key={result.data.id} job={result.data} /> :
    <section className="job-editor"><h1>Edit job</h1><LoadState {...result} loading="Loading posting…" /></section>;
}

export function JobForm({ job }: { job?: Job }) {
  const { token, logout } = useOutletContext<SessionAccess>();
  const navigate = useNavigate();
  const state = useNavigationState();
  const list = { pathname: '/employer/jobs', search: state.listSearch };
  const [error, setError] = useState('');
  const [invalidField, setInvalidField] = useState<string>();
  const [pending, setPending] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const changes: Partial<Record<keyof JobFields | 'status', string>> = {};
    for (const { name, min, max, label } of textFields) {
      const value = String(data.get(name) ?? '').trim();
      const length = Array.from(value).length;
      if (length < min || length > max) {
        setInvalidField(name);
        setError(label + ' must contain ' + min + '–' + max + ' characters.');
        const field = form.elements.namedItem(name);
        if (field instanceof HTMLElement) field.focus();
        return;
      }
      if (value !== job?.[name]) changes[name] = value;
    }
    for (const name of ['work_mode', 'employment_type', 'status'] as const) {
      const value = data.get(name);
      if (typeof value === 'string' && value !== job?.[name]) changes[name] = value;
    }
    if (!Object.keys(changes).length) {
      navigate(list);
      return;
    }
    setPending(true);
    setInvalidField(undefined);
    setError('');
    const request = new AbortController();
    controller.current = request;
    try {
      await saveJob(job?.id, changes, token, request.signal);
      if (!request.signal.aborted) {
        const notice = !job ? 'Job published.' : changes.status === 'Closed' ? 'Job closed.' : 'Changes saved.';
        navigate(list, { replace: true, state: { notice } });
      }
    } catch (reason) {
      if (request.signal.aborted) return;
      if (reason instanceof ApiError && reason.status === 401) logout();
      else setError(errorMessage(reason));
    } finally {
      if (!request.signal.aborted) setPending(false);
    }
  }

  return <section className="job-editor">
    <Link className="back-link" to={list}>Back to my postings</Link>
    <h1>{job ? 'Edit job' : 'Create a job'}</h1>
    <form className="panel form-stack" onSubmit={submit} onChange={event => {
      if (event.target instanceof HTMLElement && event.target.id === invalidField) {
        setInvalidField(undefined);
        setError('');
      }
    }}>
      {textFields.map(({ name, label, min, max }) => <div className="field" key={name}>
        <label htmlFor={name}>{label}</label>
        {name === 'description' ? <textarea id={name} name={name} defaultValue={job?.description}
          required rows={7} aria-invalid={invalidField === name || undefined}
          aria-describedby={invalidField === name ? 'description-help job-error' : 'description-help'} /> :
          <input id={name} name={name} defaultValue={job?.[name]} required aria-invalid={invalidField === name || undefined}
            aria-describedby={invalidField === name ? 'job-error' : undefined} />}
        {invalidField === name && <p id="job-error" className="form-error" role="alert">{error}</p>}
        {name === 'description' && <small id="description-help">Use {min}–{max.toLocaleString()} characters.</small>}
      </div>)}
      <div className="choice-grid">
        <label className="field">Work mode<select name="work_mode" required defaultValue={job?.work_mode ?? ''}>
          <option value="" disabled>Select work mode</option>{workModes.map(mode => <option key={mode}>{mode}</option>)}
        </select></label>
        <label className="field">Employment type<select name="employment_type" required defaultValue={job?.employment_type ?? ''}>
          <option value="" disabled>Select employment type</option>{employmentTypes.map(type => <option key={type}>{type}</option>)}
        </select></label>
      </div>
      {job && <div className="field"><label htmlFor="status">Posting status</label><select id="status" name="status" defaultValue={job.status} aria-describedby="status-help">
        <option>Published</option><option>Closed</option></select>
        <small id="status-help">Closed postings are hidden from public search.</small>
      </div>}
      {error && !invalidField && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions"><button disabled={pending}>{pending ? 'Saving…' : job ? 'Save changes' : 'Publish job'}</button>
        <Link to={list}>Cancel</Link></div>
    </form>
  </section>;
}
