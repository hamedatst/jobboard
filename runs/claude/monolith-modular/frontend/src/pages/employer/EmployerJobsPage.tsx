import { Navigate, useLocation, useSearchParams } from 'react-router';

import { fetchEmployerJobs, updateJob } from '../../api/jobs';
import { useAuthorizedRequest } from '../../auth/useAuthorizedRequest';
import { ActionMessage } from '../../components/feedback/ActionMessage';
import { EmptyState } from '../../components/feedback/EmptyState';
import { Container } from '../../components/layout/Container';
import { PageHeader } from '../../components/layout/PageHeader';
import { PagedListSection } from '../../components/lists/PagedListSection';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { useApiResource } from '../../hooks/useApiResource';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useItemAction } from '../../hooks/useItemAction';
import { jobStatusChangedMessage } from '../../jobs/messages';
import { EMPLOYER_JOBS_PATH, NEW_JOB_PATH } from '../../jobs/paths';
import { pathOf } from '../../navigation/locationState';
import { pathWithQuery, readPageParam, withPageParam } from '../../navigation/pageParam';
import type { Job } from '../../types/job';
import pageStyles from '../Page.module.css';
import { EmployerJobItem } from './EmployerJobItem';

function pagePath(page: number): string {
  return pathWithQuery(EMPLOYER_JOBS_PATH, withPageParam(new URLSearchParams(), page));
}

/**
 * The employer's job management dashboard: all of their jobs, published and
 * closed, newest first, with actions to edit, close and reopen them.
 */
export function EmployerJobsPage() {
  useDocumentTitle('My jobs');
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const page = readPageParam(searchParams);
  const { user, authorized } = useAuthorizedRequest();
  const jobs = useApiResource(user && `${String(user.id)}:${String(page)}`, (signal) =>
    authorized((accessToken) => fetchEmployerJobs(page, accessToken, signal)),
  );
  // Closing or reopening a job: one at a time, the outcome announced or shown next to the job.
  const statusChange = useItemAction();

  const canonicalPath = pagePath(page);
  if (pathWithQuery(EMPLOYER_JOBS_PATH, searchParams) !== canonicalPath) {
    return <Navigate to={canonicalPath} replace />;
  }

  function toggleStatus(job: Job) {
    const nextStatus = job.status === 'Published' ? 'Closed' : 'Published';
    return statusChange.run(job.id, async () => {
      const updated = await authorized((accessToken) =>
        updateJob(job.id, { status: nextStatus }, accessToken),
      );
      jobs.updateData((current) => ({
        ...current,
        items: current.items.map((item) => (item.id === updated.id ? updated : item)),
      }));
      return jobStatusChangedMessage(updated.title, updated.status === 'Closed');
    });
  }

  const returnTo = pathOf(location);

  return (
    <Container className={pageStyles.page}>
      <PageHeader
        title="My jobs"
        description="Create, edit, close and reopen your job postings. Closed jobs are hidden from the public job search."
        actions={<ButtonLink to={NEW_JOB_PATH}>Post a job</ButtonLink>}
      />
      <PagedListSection
        title="Your job postings"
        focusKey={String(page)}
        state={jobs.state}
        onRetry={jobs.reload}
        noun={{ singular: 'job posting', plural: 'job postings' }}
        requestedPage={page}
        pathForPage={pagePath}
        paginationLabel="Job postings pages"
        messages={<ActionMessage message={statusChange.successMessage} />}
        renderItem={(job) => (
          <EmployerJobItem
            job={job}
            returnTo={returnTo}
            isChangingStatus={statusChange.pendingId === job.id}
            statusError={statusChange.errorFor(job.id)}
            onToggleStatus={(selected) => {
              void toggleStatus(selected);
            }}
          />
        )}
        empty={
          <EmptyState
            headingLevel={3}
            title="You have not posted any jobs yet"
            description="Publish your first opening and it will appear in the public job search right away."
            action={<ButtonLink to={NEW_JOB_PATH}>Post your first job</ButtonLink>}
          />
        }
      />
    </Container>
  );
}
