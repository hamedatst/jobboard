import { useRef } from 'react';
import { useLocation, useSearchParams } from 'react-router';

import { fetchMyApplications } from '../api/applicationsApi';
import { PageHeader } from '../components/layout/PageHeader';
import { ButtonLink } from '../components/ui/ButtonLink';
import { EmptyState } from '../components/ui/EmptyState';
import { PaginatedList } from '../components/ui/PaginatedList';
import { FileTextIcon, SearchIcon } from '../components/ui/icons';
import { CandidateApplicationCard } from '../features/applications/CandidateApplicationCard';
import { useAccessToken } from '../features/auth/useAccessToken';
import { useResource } from '../hooks/useResource';
import { listSummary, parsePageParam } from '../utils/pagination';
import { pageTitle } from '../utils/pageTitle';
import styles from './ListPage.module.css';

/** The candidate's applications dashboard: every application with its job and status. */
export function MyApplicationsPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const page = parsePageParam(searchParams.get('page'));
  const { accessToken, handleAuthError } = useAccessToken();
  const { state, retry } = useResource(
    `${page}|${accessToken ?? ''}`,
    (signal) => fetchMyApplications(page, { accessToken, signal }),
    { onError: handleAuthError },
  );
  const listHeading = useRef<HTMLHeadingElement>(null);
  const loaded = state.status === 'success' ? state.data : null;
  const from = `${location.pathname}${location.search}`;

  /** The user replaced the list (another page, retry): keep keyboard focus on the list. */
  function focusList() {
    listHeading.current?.focus();
  }

  return (
    <div className={styles.page}>
      <title>{pageTitle('Your applications')}</title>
      <PageHeader
        title="Your applications"
        description="Every job you’ve applied for, with the latest status from the employer."
        actions={
          <ButtonLink to="/" variant="secondary">
            <SearchIcon className={styles.icon} />
            Find more jobs
          </ButtonLink>
        }
      />

      <section className={styles.list} aria-labelledby="my-applications-title">
        <div className={styles.listHeader}>
          <h2 id="my-applications-title" ref={listHeading} tabIndex={-1} className={styles.title}>
            All applications
          </h2>
          <p role="status" className={styles.summary}>
            {loaded && listSummary(loaded, 'application', 'applications')}
          </p>
        </div>
        <PaginatedList
          state={state}
          loadingLabel="Loading your applications…"
          errorTitle="We couldn’t load your applications"
          onRetry={() => {
            retry();
            focusList();
          }}
          emptyState={
            <EmptyState
              headingLevel="h3"
              icon={<FileTextIcon />}
              title="You haven’t applied for any jobs yet"
              description="Find an opening that suits you and apply with a short cover letter."
              action={<ButtonLink to="/">Browse jobs</ButtonLink>}
            />
          }
          itemsNoun="applications"
          icon={<FileTextIcon />}
          paginationLabel="Application pages"
          onNavigate={focusList}
          itemKey={(application) => application.id}
          renderItem={(application) => (
            <CandidateApplicationCard application={application} from={from} />
          )}
        />
      </section>
    </div>
  );
}
