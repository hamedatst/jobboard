import { useLocation } from 'react-router';
import { fetchEmployerJobs, JOBS_PAGE_SIZE, setJobStatus } from '../api/jobs';
import { SectionLoadFailure } from '../components/feedback/LoadFailure';
import { ActionFeedback } from '../components/ui/ActionFeedback';
import { ButtonLink } from '../components/ui/Button';
import { BriefcaseIcon, PlusIcon } from '../components/ui/icons';
import { ItemList, ListSection } from '../components/ui/ListSection';
import { LoadingState } from '../components/ui/LoadingState';
import { PageHeader } from '../components/ui/PageHeader';
import { Pagination } from '../components/ui/Pagination';
import { StatePanel } from '../components/ui/StatePanel';
import { useSession, type ActiveSession } from '../features/auth/useSession';
import { useSessionAction } from '../features/auth/useSessionAction';
import { useSessionData } from '../features/auth/useSessionData';
import { EmployerJobCard } from '../features/jobs/EmployerJobCard';
import { describeJobRequestFailure } from '../features/jobs/jobErrors';
import { readEmployerJobsNotice } from '../features/jobs/jobNavigationState';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useFocusAfterChange } from '../hooks/useFocusAfterChange';
import { usePageParam } from '../hooks/usePageParam';
import { pageCount, pageOnlyLink } from '../lib/pagination';
import type { Job } from '../types/jobs';
import styles from './EmployerJobsPage.module.css';

const NOTICE_TEXT = {
  created: (title: string) => ({
    title: 'Job published',
    description: `“${title}” is now visible in public job search.`,
  }),
  updated: (title: string) => ({
    title: 'Changes saved',
    description: `Your changes to “${title}” have been saved.`,
  }),
};

function EmployerJobs({ session }: { session: ActiveSession }) {
  const location = useLocation();
  const page = usePageParam();
  const { state, retry, setData, sessionEnded } = useSessionData(
    session,
    `employer-jobs:${String(page)}`,
    (accessToken, signal) => fetchEmployerJobs(accessToken, page, signal),
  );
  const focus = useFocusAfterChange(page);
  const statusChange = useSessionAction(session, {
    perform: (accessToken, job: Job) =>
      setJobStatus(accessToken, job.id, job.status === 'Published' ? 'Closed' : 'Published'),
    onSuccess: (updated) => {
      if (state.status === 'success') {
        setData({
          ...state.data,
          items: state.data.items.map((item) => (item.id === updated.id ? updated : item)),
        });
      }
      return updated.status === 'Closed'
        ? `“${updated.title}” is closed. It no longer appears in public search.`
        : `“${updated.title}” is published again and appears in public search.`;
    },
    describeFailure: describeJobRequestFailure,
  });
  const notice = readEmployerJobsNotice(location.state);
  const noticeText = notice ? NOTICE_TEXT[notice.kind](notice.jobTitle) : null;
  const success = statusChange.confirmation ? { title: statusChange.confirmation } : noticeText;

  return (
    <>
      <ActionFeedback success={success} failure={statusChange.failure} />

      {state.status === 'loading' || sessionEnded ? (
        <LoadingState label="Loading your jobs…" />
      ) : null}
      {state.status === 'error' && !sessionEnded ? (
        <SectionLoadFailure
          error={state.error}
          onRetry={() => {
            focus.request();
            retry();
          }}
          describe={describeJobRequestFailure}
          headingRef={focus.focusTarget}
        />
      ) : null}
      {state.status === 'success' ? (
        state.data.items.length === 0 ? (
          state.data.total === 0 ? (
            <StatePanel
              icon={<BriefcaseIcon />}
              title="You have not posted any jobs yet"
              description={
                <p>Publish your first job to start receiving applications from candidates.</p>
              }
              actions={
                <ButtonLink to="/employer/jobs/new" icon={<PlusIcon />}>
                  Post your first job
                </ButtonLink>
              }
              headingRef={focus.focusTarget}
            />
          ) : (
            <StatePanel
              icon={<BriefcaseIcon />}
              title="There are no jobs on this page"
              description={<p>The list may have changed since the link was created.</p>}
              actions={<ButtonLink to={pageOnlyLink(1)}>Go to the first page</ButtonLink>}
              headingRef={focus.focusTarget}
            />
          )
        ) : (
          <ListSection title="Your jobs" count={state.data.total} headingRef={focus.focusTarget}>
            <ItemList>
              {state.data.items.map((job) => (
                <EmployerJobCard
                  key={job.id}
                  job={job}
                  isUpdating={statusChange.pending?.id === job.id}
                  onToggleStatus={statusChange.run}
                />
              ))}
            </ItemList>
            <Pagination
              label="Your jobs pages"
              page={page}
              totalPages={pageCount(state.data.total, JOBS_PAGE_SIZE)}
              pageLink={pageOnlyLink}
            />
          </ListSection>
        )
      ) : null}
    </>
  );
}

/** Employer job management dashboard: all own jobs, with editing, closing, and reopening. */
export function EmployerJobsPage() {
  useDocumentTitle('My jobs');
  const session = useSession();
  if (session === null) {
    return null;
  }

  return (
    <div className={styles.page}>
      <PageHeader
        title="My jobs"
        description="Publish jobs, keep them up to date, and close them when you stop accepting applications."
        actions={
          <ButtonLink to="/employer/jobs/new" icon={<PlusIcon />}>
            Post a job
          </ButtonLink>
        }
      />
      <EmployerJobs session={session} />
    </div>
  );
}
