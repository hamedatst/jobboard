import { Navigate, useLocation, useSearchParams } from 'react-router';

import { fetchMyApplications } from '../../api/applications';
import { MY_APPLICATIONS_PATH } from '../../applications/paths';
import { useAuthorizedRequest } from '../../auth/useAuthorizedRequest';
import { EmptyState } from '../../components/feedback/EmptyState';
import { Container } from '../../components/layout/Container';
import { PageHeader } from '../../components/layout/PageHeader';
import { PagedListSection } from '../../components/lists/PagedListSection';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { useApiResource } from '../../hooks/useApiResource';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { JOB_SEARCH_PATH } from '../../jobs/searchParams';
import { pathOf } from '../../navigation/locationState';
import { pathWithQuery, readPageParam, withPageParam } from '../../navigation/pageParam';
import pageStyles from '../Page.module.css';
import { CandidateApplicationItem } from './CandidateApplicationItem';

function pagePath(page: number): string {
  return pathWithQuery(MY_APPLICATIONS_PATH, withPageParam(new URLSearchParams(), page));
}

/**
 * The candidate's applications dashboard: every application they submitted,
 * newest first, with the job, the submission date and the current status.
 */
export function MyApplicationsPage() {
  useDocumentTitle('My applications');
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const page = readPageParam(searchParams);
  const { user, authorized } = useAuthorizedRequest();
  const applications = useApiResource(user && `${String(user.id)}:${String(page)}`, (signal) =>
    authorized((accessToken) => fetchMyApplications(page, accessToken, { signal })),
  );

  const canonicalPath = pagePath(page);
  if (pathWithQuery(MY_APPLICATIONS_PATH, searchParams) !== canonicalPath) {
    return <Navigate to={canonicalPath} replace />;
  }

  const returnTo = pathOf(location);

  return (
    <Container className={pageStyles.page}>
      <PageHeader
        title="My applications"
        description="Follow the status of every job you have applied for. Employers update the status as they review applications."
        actions={
          <ButtonLink to={JOB_SEARCH_PATH} variant="secondary">
            Find more jobs
          </ButtonLink>
        }
      />
      <PagedListSection
        title="Your applications"
        focusKey={String(page)}
        state={applications.state}
        onRetry={applications.reload}
        noun={{ singular: 'application', plural: 'applications' }}
        requestedPage={page}
        pathForPage={pagePath}
        paginationLabel="Applications pages"
        renderItems={(items) => (
          <ul className={pageStyles.cardList}>
            {items.map((application) => (
              <li key={application.id}>
                <CandidateApplicationItem application={application} returnTo={returnTo} />
              </li>
            ))}
          </ul>
        )}
        empty={
          <EmptyState
            headingLevel={3}
            title="You have not applied for any jobs yet"
            description="Find a role that suits you and apply with a short cover letter. Your applications will be listed here."
            action={<ButtonLink to={JOB_SEARCH_PATH}>Browse jobs</ButtonLink>}
          />
        }
      />
    </Container>
  );
}
