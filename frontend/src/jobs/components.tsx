import type { Job } from './api'

export function JobMeta({ job }: { job: Job }) {
  return (
    <ul className="job-meta" aria-label="Job details">
      <li>{job.location}</li>
      <li>{job.work_mode}</li>
      <li>{job.employment_type}</li>
    </ul>
  )
}

export function PostedDate({ job }: { job: Job }) {
  return (
    <time dateTime={job.created_at}>
      {new Date(job.created_at).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })}
    </time>
  )
}
