import { useLocation, useSearchParams } from 'react-router';

import { fetchEmployerJobs, updateJob } from '../api/jobsApi';
import { NEW_JOB_PATH } from '../app/paths';
import { PageHeader } from '../components/layout/PageHeader';
import { Alert } from '../components/ui/Alert';
import { ButtonLink } from '../components/ui/ButtonLink';
import { EmptyState } from '../components/ui/EmptyState';
import { ListSection } from '../components/ui/ListSection';
import { BriefcaseIcon, PlusIcon } from '../components/ui/icons';
import { useAccessToken } from '../features/auth/useAccessToken';
import { useAuthorizedResource } from '../features/auth/useAuthorizedResource';
import { EmployerJobCard } from '../features/jobs/EmployerJobCard';
import type { JobNotice } from '../features/jobs/jobNavigation';
import { useJobNotice } from '../features/jobs/useJobNotice';
import { useFocusTarget } from '../hooks/useFocusTarget';
import type { Job, JobStatus } from '../types/jobs';
import { listSummary, parsePageParam } from '../utils/pagination';
import { pageTitle } from '../utils/pageTitle';
import styles from './ListPage.module.css';

/** The employer's job management dashboard: all of their jobs, published and closed. */
export function EmployerJobsPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const page = parsePageParam(searchParams.get('page'));
  const { authorizedRequest } = useAccessToken();
  const jobs = useAuthorizedResource(`employer-jobs|${page}`, (context) =>
    fetchEmployerJobs(page, context),
  );
  const [listHeading, focusListHeading] = useFocusTarget<HTMLHeadingElement>();
  const { notice, dismissNotice } = useJobNotice();
  const from = `${location.pathname}${location.search}`;

  /** The user replaced the list (another page, retry): keep keyboard focus on the list. */
  function focusList() {
    dismissNotice();
    focusListHeading();
  }

  async function changeStatus(job: Job, status: JobStatus) {
    const updated = await authorizedRequest((accessToken) =>
      updateJob(job.id, { status }, accessToken),
    );
    // Show the new status in place; the job stays where it is in the list until it reloads.
    jobs.update((loaded) => ({
      ...loaded,
      items: loaded.items.map((item) => (item.id === updated.id ? updated : item)),
    }));
  }

  return (
    <div className={styles.page}>
      <title>{pageTitle('Your job postings')}</title>
      <PageHeader
        title="Your job postings"
        description="Publish openings, keep them up to date and close them once they’re filled."
        actions={
          <ButtonLink to={NEW_JOB_PATH} state={{ from }}>
            <PlusIcon />
            Post a job
          </ButtonLink>
        }
      />
      {notice && <SavedNotice notice={notice} />}

      <ListSection
        title="All postings"
        summarize={(loaded) => listSummary(loaded, 'job posting', 'job postings')}
        headingRef={listHeading}
        state={jobs.state}
        loadingLabel="Loading your jobs…"
        errorTitle="We couldn’t load your jobs"
        onRetry={jobs.retry}
        emptyState={
          <EmptyState
            headingLevel="h3"
            icon={<BriefcaseIcon />}
            title="You haven’t posted any jobs yet"
            description="Publish your first opening and it will appear in job search right away."
            action={<ButtonLink to={NEW_JOB_PATH}>Post your first job</ButtonLink>}
          />
        }
        itemsNoun="jobs"
        icon={<BriefcaseIcon />}
        paginationLabel="Job postings pages"
        onNavigate={focusList}
        itemKey={(job) => job.id}
        renderItem={(job) => (
          <EmployerJobCard job={job} from={from} onStatusChange={changeStatus} />
        )}
      />
    </div>
  );
}

function SavedNotice({ notice }: { notice: JobNotice }) {
  return notice.kind === 'created' ? (
    <Alert tone="success" title="Job published">
      “{notice.title}” is now visible in job search.
    </Alert>
  ) : (
    <Alert tone="success" title="Changes saved">
      Your changes to “{notice.title}” were saved.
    </Alert>
  );
}
