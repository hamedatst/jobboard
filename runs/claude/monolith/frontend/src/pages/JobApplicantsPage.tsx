import { useParams } from 'react-router';
import {
  APPLICATIONS_PAGE_SIZE,
  fetchJobApplicants,
  updateApplicationStatus,
} from '../api/applications';
import { fetchJob } from '../api/jobs';
import { PageLoadFailure, SectionLoadFailure } from '../components/feedback/LoadFailure';
import { PageLoading } from '../components/feedback/PageLoading';
import { ActionFeedback } from '../components/ui/ActionFeedback';
import { Alert } from '../components/ui/Alert';
import { BackLink } from '../components/ui/BackLink';
import { ButtonLink } from '../components/ui/Button';
import { UsersIcon } from '../components/ui/icons';
import { ItemList, ListSection } from '../components/ui/ListSection';
import { LoadingState } from '../components/ui/LoadingState';
import { PageHeader } from '../components/ui/PageHeader';
import { PageMessage } from '../components/ui/PageMessage';
import { Pagination } from '../components/ui/Pagination';
import { StatePanel } from '../components/ui/StatePanel';
import { ApplicantCard, type PendingStatusChange } from '../features/applications/ApplicantCard';
import { describeStatusChangeFailure } from '../features/applications/applicationErrors';
import { statusConfirmation } from '../features/applications/applicationStatus';
import { useSession, type ActiveSession } from '../features/auth/useSession';
import { useSessionAction } from '../features/auth/useSessionAction';
import { useSessionData } from '../features/auth/useSessionData';
import { describeJobRequestFailure } from '../features/jobs/jobErrors';
import { JobNotFound } from '../features/jobs/JobNotFound';
import { parseJobId } from '../features/jobs/jobSearchParams';
import { JobStatusBadge } from '../features/jobs/JobStatusBadge';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useFocusAfterChange } from '../hooks/useFocusAfterChange';
import { usePageParam } from '../hooks/usePageParam';
import { pageCount, pageOnlyLink } from '../lib/pagination';
import { isNotFound } from '../lib/requestErrors';
import type { Job } from '../types/jobs';
import styles from './JobApplicantsPage.module.css';

function Applicants({ job, session }: { job: Job; session: ActiveSession }) {
  const page = usePageParam();
  const { state, retry, setData, sessionEnded } = useSessionData(
    session,
    `applicants:${String(job.id)}:${String(page)}`,
    (accessToken, signal) => fetchJobApplicants(accessToken, job.id, page, signal),
  );
  const focus = useFocusAfterChange(page);
  const statusChange = useSessionAction(session, {
    perform: (accessToken, change: PendingStatusChange) =>
      updateApplicationStatus(accessToken, change.applicant.id, change.status),
    onSuccess: (updated, change) => {
      if (state.status === 'success') {
        setData({
          ...state.data,
          items: state.data.items.map((item) =>
            item.id === updated.id ? { ...item, ...updated } : item,
          ),
        });
      }
      return statusConfirmation(change.applicant.candidateEmail, updated.status);
    },
    describeFailure: describeStatusChangeFailure,
  });

  return (
    <>
      <ActionFeedback
        success={statusChange.confirmation ? { title: statusChange.confirmation } : null}
        failure={statusChange.failure}
      />
      {state.status === 'loading' || sessionEnded ? (
        <LoadingState label="Loading applicants…" />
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
              icon={<UsersIcon />}
              title="No applications yet"
              description={<p>Candidates who apply for this job will appear here.</p>}
              headingRef={focus.focusTarget}
            />
          ) : (
            <StatePanel
              icon={<UsersIcon />}
              title="There are no applications on this page"
              description={<p>The list may have changed since the link was created.</p>}
              actions={<ButtonLink to={pageOnlyLink(1)}>Go to the first page</ButtonLink>}
              headingRef={focus.focusTarget}
            />
          )
        ) : (
          <ListSection title="Applications" count={state.data.total} headingRef={focus.focusTarget}>
            <ItemList>
              {state.data.items.map((applicant) => (
                <ApplicantCard
                  key={applicant.id}
                  applicant={applicant}
                  pending={statusChange.pending}
                  onChangeStatus={(selected, status) => {
                    statusChange.run({ applicant: selected, status });
                  }}
                />
              ))}
            </ItemList>
            <Pagination
              label="Applications pages"
              page={page}
              totalPages={pageCount(state.data.total, APPLICATIONS_PAGE_SIZE)}
              pageLink={pageOnlyLink}
            />
          </ListSection>
        )
      ) : null}
    </>
  );
}

function NotYourJob() {
  useDocumentTitle('Applicants not available');
  return (
    <PageMessage
      eyebrow="Not available"
      title="You can only view applicants for your own jobs"
      description="This job was posted by another employer."
      actions={<ButtonLink to="/employer/jobs">Go to my jobs</ButtonLink>}
    />
  );
}

function JobApplicants({ jobId, session }: { jobId: number; session: ActiveSession }) {
  const { state, retry, sessionEnded } = useSessionData(
    session,
    `job:${String(jobId)}`,
    (accessToken, signal) => fetchJob(jobId, { accessToken, signal }),
  );
  const job = state.status === 'success' ? state.data : null;
  useDocumentTitle(job ? `Applicants for ${job.title}` : 'Applicants');

  if (state.status === 'loading' || sessionEnded) {
    return <PageLoading title="Applicants" label="Loading job…" />;
  }
  if (state.status === 'error') {
    if (isNotFound(state.error)) {
      return <JobNotFound />;
    }
    return (
      <PageLoadFailure error={state.error} onRetry={retry} describe={describeJobRequestFailure} />
    );
  }
  if (state.data.employerId !== session.user.id) {
    return <NotYourJob />;
  }
  const loaded = state.data;

  return (
    <div className={styles.page}>
      <BackLink to="/employer/jobs">Back to my jobs</BackLink>
      <PageHeader
        title={`Applicants for “${loaded.title}”`}
        description={
          <span className={styles.jobLine}>
            {loaded.companyName} · <JobStatusBadge status={loaded.status} />
          </span>
        }
      />
      {loaded.status === 'Closed' ? (
        <Alert tone="info" title="This job is closed">
          <p>It accepts no new applications. The applications below remain available.</p>
        </Alert>
      ) : null}
      <Applicants job={loaded} session={session} />
    </div>
  );
}

/** Applicants list for an employer-owned job, with status updates. */
export function JobApplicantsPage() {
  const session = useSession();
  const { jobId } = useParams();
  const id = parseJobId(jobId);
  if (session === null) {
    return null;
  }
  return id === null ? <JobNotFound /> : <JobApplicants key={id} jobId={id} session={session} />;
}
