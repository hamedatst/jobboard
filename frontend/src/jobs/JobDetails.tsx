import { Link, useLocation, useParams } from 'react-router-dom';
import { loadJob } from './api';
import { JobMeta, LoadState, PostedDate } from './JobList';
import { useJobResource } from './useJobResource';

export function JobDetails() {
  const { id } = useParams();
  const { state } = useLocation();
  const result = useJobResource('/jobs/' + encodeURIComponent(id ?? ''), loadJob);
  const job = result.data;
  return <section className="job-detail">
    <Link className="back-link" to={{ pathname: '/jobs', search: state?.listSearch }}>Back to jobs</Link>
    {job ? <article className="panel">
      <p className="company">{job.company_name}</p><h1>{job.title}</h1>
      <JobMeta job={job} /><p>Posted <PostedDate job={job} /></p>
      <h2>Job description</h2><p className="description">{job.description}</p>
    </article> : <LoadState {...result} />}
  </section>;
}
