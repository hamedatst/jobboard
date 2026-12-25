import { Link } from 'react-router-dom';
import { type Job, type JobPage } from './api';

export function LoadState({ error, retry }: { error?: string; retry: () => void }) {
  return error ? <div className="panel"><p role="alert">{error}</p><button onClick={retry}>Try again</button></div>
    : <p role="status">Loading postings…</p>;
}

export function JobMeta({ job }: { job: Job }) {
  return <ul className="job-meta" aria-label="Job information">
    <li>{job.location}</li><li>{job.work_mode}</li><li>{job.employment_type}</li>
  </ul>;
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
export function PostedDate({ job }: { job: Job }) {
  return <time dateTime={job.created_at}>{dateFormat.format(new Date(job.created_at))}</time>;
}

interface Props { data: JobPage; query: URLSearchParams; employer?: boolean }
export function JobList({ data, query, employer }: Props) {
  const { items, total, page, page_size: size } = data;
  const pages = Math.ceil(total / size);
  function pageLink(n: number) {
    const params = new URLSearchParams(query);
    params.set('page', String(n));
    return '?' + params.toString();
  }
  const state = { listSearch: query.toString() };
  return <>
    <div className="results-heading">
      <h2 aria-live="polite">{total} {total === 1 ? 'posting' : 'postings'}</h2>
      {total > 0 && <span>Newest first</span>}
    </div>
    {items.length > 0 ? <ul className="postings">
      {items.map(job => <li key={job.id} className="job-card panel">
        <div className="card-top"><span className="company">{job.company_name}</span>
          {employer && <span className="job-status">{job.status}</span>}
        </div>
        <h3><Link to={employer ? '/employer/jobs/' + job.id + '/edit' : '/jobs/' + job.id} state={state}>{job.title}</Link></h3>
        <JobMeta job={job} />
        <div className="card-foot"><span>Posted <PostedDate job={job} /></span>
          {employer && <Link to={'/employer/jobs/' + job.id + '/edit'} state={state}
            aria-label={'Edit ' + job.title}>{job.status === 'Published' ? 'Edit or close posting' : 'Edit posting'}</Link>}
        </div>
      </li>)}
    </ul> : <p className="panel">{page > 1 ? 'There are no postings on this page.' :
      employer ? 'Your published and closed postings will appear here.' :
      'No published jobs match this search.'}</p>}
    {(page > 1 || pages > 1) && <nav className="pagination" aria-label="Posting pages">
      {page > 1 && <Link to={pageLink(Math.min(page - 1, pages || 1))}>Previous</Link>}
      <span>Page {page}{pages > 0 && ' of ' + pages}</span>
      {page < pages && <Link to={pageLink(page + 1)}>Next</Link>}
    </nav>}
  </>;
}
