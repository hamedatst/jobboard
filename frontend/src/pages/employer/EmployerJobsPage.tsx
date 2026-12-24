import { useState } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router';

import { errorMessage } from '../../api/client';
import { fetchEmployerJobs, updateJob } from '../../api/jobs';
import { useAuthorizedRequest } from '../../auth/useAuthorizedRequest';
import { Alert } from '../../components/feedback/Alert';
import { EmptyState } from '../../components/feedback/EmptyState';
import { Container } from '../../components/layout/Container';
import { PageHeader } from '../../components/layout/PageHeader';
import { PagedListSection } from '../../components/lists/PagedListSection';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { useApiResource } from '../../hooks/useApiResource';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { jobStatusChangedMessage } from '../../jobs/messages';
import { EMPLOYER_JOBS_PATH, NEW_JOB_PATH } from '../../jobs/paths';
import { pathOf } from '../../navigation/locationState';
import { pathWithQuery, readPageParam, withPageParam } from '../../navigation/pageParam';
import type { Job } from '../../types/job';
import pageStyles from '../Page.module.css';
import styles from './EmployerJobsPage.module.css';
import { EmployerJobItem } from './EmployerJobItem';

interface StatusChangeOutcome {
  jobId: number;
  ok: boolean;
  message: string;
}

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
  const [pendingJobId, setPendingJobId] = useState<number | null>(null);
  // The result of the last status change, shown as a message or next to the job.
  const [outcome, setOutcome] = useState<StatusChangeOutcome | null>(null);

  const canonicalPath = pagePath(page);
  if (pathWithQuery(EMPLOYER_JOBS_PATH, searchParams) !== canonicalPath) {
    return <Navigate to={canonicalPath} replace />;
  }

  async function toggleStatus(job: Job) {
    if (pendingJobId !== null) {
      return;
    }
    const nextStatus = job.status === 'Published' ? 'Closed' : 'Published';
    setPendingJobId(job.id);
    setOutcome(null);
    try {
      const updated = await authorized((accessToken) =>
        updateJob(job.id, { status: nextStatus }, accessToken),
      );
      jobs.updateData((current) => ({
        ...current,
        items: current.items.map((item) => (item.id === updated.id ? updated : item)),
      }));
      setOutcome({
        jobId: job.id,
        ok: true,
        message: jobStatusChangedMessage(updated.title, updated.status === 'Closed'),
      });
    } catch (error) {
      setOutcome({ jobId: job.id, ok: false, message: errorMessage(error) });
    } finally {
      setPendingJobId(null);
    }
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
        messages={
          // A persistent live region, so that status changes are announced.
          <div aria-live="polite" className={styles.messages}>
            {outcome?.ok && (
              <Alert variant="success" announce={false}>
                {outcome.message}
              </Alert>
            )}
          </div>
        }
        renderItems={(items) => (
          <ul className={styles.list}>
            {items.map((job) => (
              <li key={job.id}>
                <EmployerJobItem
                  job={job}
                  returnTo={returnTo}
                  isChangingStatus={pendingJobId === job.id}
                  statusError={
                    outcome && !outcome.ok && outcome.jobId === job.id ? outcome.message : undefined
                  }
                  onToggleStatus={(selected) => {
                    void toggleStatus(selected);
                  }}
                />
              </li>
            ))}
          </ul>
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
