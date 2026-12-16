import { APPLICATIONS_PAGE_SIZE, fetchMyApplications } from '../api/applications';
import { SectionLoadFailure } from '../components/feedback/LoadFailure';
import { ButtonLink } from '../components/ui/Button';
import { FileTextIcon, SearchIcon } from '../components/ui/icons';
import { ItemList, ListSection } from '../components/ui/ListSection';
import { LoadingState } from '../components/ui/LoadingState';
import { PageHeader } from '../components/ui/PageHeader';
import { Pagination } from '../components/ui/Pagination';
import { StatePanel } from '../components/ui/StatePanel';
import { CandidateApplicationCard } from '../features/applications/CandidateApplicationCard';
import { useSession, type ActiveSession } from '../features/auth/useSession';
import { useSessionData } from '../features/auth/useSessionData';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useFocusAfterChange } from '../hooks/useFocusAfterChange';
import { usePageParam } from '../hooks/usePageParam';
import { pageCount, pageOnlyLink } from '../lib/pagination';
import styles from './MyApplicationsPage.module.css';

function MyApplications({ session }: { session: ActiveSession }) {
  const page = usePageParam();
  const { state, retry, sessionEnded } = useSessionData(
    session,
    `my-applications:${String(page)}`,
    (accessToken, signal) => fetchMyApplications(accessToken, page, signal),
  );
  const focus = useFocusAfterChange(page);

  if (state.status === 'loading' || sessionEnded) {
    return <LoadingState label="Loading your applications…" />;
  }
  if (state.status === 'error') {
    return (
      <SectionLoadFailure
        error={state.error}
        onRetry={() => {
          focus.request();
          retry();
        }}
        headingRef={focus.focusTarget}
      />
    );
  }
  const { items, total } = state.data;
  if (items.length === 0) {
    return total === 0 ? (
      <StatePanel
        icon={<FileTextIcon />}
        headingRef={focus.focusTarget}
        title="You have not applied for any jobs yet"
        description={<p>Find a job you like and apply with a short cover letter.</p>}
        actions={
          <ButtonLink to="/jobs" icon={<SearchIcon />}>
            Browse jobs
          </ButtonLink>
        }
      />
    ) : (
      <StatePanel
        icon={<FileTextIcon />}
        headingRef={focus.focusTarget}
        title="There are no applications on this page"
        description={<p>The list may have changed since the link was created.</p>}
        actions={<ButtonLink to={pageOnlyLink(1)}>Go to the first page</ButtonLink>}
      />
    );
  }

  return (
    <ListSection title="Your applications" count={total} headingRef={focus.focusTarget}>
      <ItemList>
        {items.map((application) => (
          <CandidateApplicationCard key={application.id} application={application} />
        ))}
      </ItemList>
      <Pagination
        label="Your applications pages"
        page={page}
        totalPages={pageCount(total, APPLICATIONS_PAGE_SIZE)}
        pageLink={pageOnlyLink}
      />
    </ListSection>
  );
}

/** Candidate applications dashboard: job title, submission date, and current status. */
export function MyApplicationsPage() {
  useDocumentTitle('My applications');
  const session = useSession();
  if (session === null) {
    return null;
  }

  return (
    <div className={styles.page}>
      <PageHeader
        title="My applications"
        description="The jobs you applied for and the current status of each application."
      />
      <MyApplications session={session} />
    </div>
  );
}
