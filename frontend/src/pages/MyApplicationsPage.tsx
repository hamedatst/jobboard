import { useLocation, useSearchParams } from 'react-router';

import { fetchMyApplications } from '../api/applicationsApi';
import { HOME_PATH } from '../app/paths';
import { PageHeader } from '../components/layout/PageHeader';
import { ButtonLink } from '../components/ui/ButtonLink';
import { EmptyState } from '../components/ui/EmptyState';
import { ListSection } from '../components/ui/ListSection';
import { FileTextIcon, SearchIcon } from '../components/ui/icons';
import { CandidateApplicationCard } from '../features/applications/CandidateApplicationCard';
import { useAuthorizedResource } from '../features/auth/useAuthorizedResource';
import { useFocusTarget } from '../hooks/useFocusTarget';
import { listSummary, parsePageParam } from '../utils/pagination';
import { pageTitle } from '../utils/pageTitle';
import styles from './ListPage.module.css';

/** The candidate's applications dashboard: every application with its job and status. */
export function MyApplicationsPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const page = parsePageParam(searchParams.get('page'));
  const applications = useAuthorizedResource(`my-applications|${page}`, (context) =>
    fetchMyApplications(page, context),
  );
  const [listHeading, focusList] = useFocusTarget<HTMLHeadingElement>();
  const from = `${location.pathname}${location.search}`;

  return (
    <div className={styles.page}>
      <title>{pageTitle('Your applications')}</title>
      <PageHeader
        title="Your applications"
        description="Every job you’ve applied for, with the latest status from the employer."
        actions={
          <ButtonLink to={HOME_PATH} variant="secondary">
            <SearchIcon />
            Find more jobs
          </ButtonLink>
        }
      />

      <ListSection
        title="All applications"
        summarize={(loaded) => listSummary(loaded, 'application', 'applications')}
        headingRef={listHeading}
        state={applications.state}
        loadingLabel="Loading your applications…"
        errorTitle="We couldn’t load your applications"
        onRetry={applications.retry}
        emptyState={
          <EmptyState
            headingLevel="h3"
            icon={<FileTextIcon />}
            title="You haven’t applied for any jobs yet"
            description="Find an opening that suits you and apply with a short cover letter."
            action={<ButtonLink to={HOME_PATH}>Browse jobs</ButtonLink>}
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
    </div>
  );
}
