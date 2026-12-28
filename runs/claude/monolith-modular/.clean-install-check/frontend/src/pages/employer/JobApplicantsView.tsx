import { useState } from 'react';
import { useLocation } from 'react-router';

import { updateApplicationStatus } from '../../api/applications';
import { errorMessage } from '../../api/client';
import {
  CLOSED_JOB_APPLICATIONS_NOTICE,
  statusUnchangedMessage,
  statusUpdatedMessage,
} from '../../applications/messages';
import { jobApplicantsPagePath } from '../../applications/paths';
import { useAuthorizedRequest } from '../../auth/useAuthorizedRequest';
import { Alert } from '../../components/feedback/Alert';
import { EmptyState } from '../../components/feedback/EmptyState';
import { JobStatusBadge } from '../../components/jobs/JobStatusBadge';
import { Container } from '../../components/layout/Container';
import { PageHeader } from '../../components/layout/PageHeader';
import { PagedListSection } from '../../components/lists/PagedListSection';
import { BackLink } from '../../components/navigation/BackLink';
import { ButtonLink } from '../../components/ui/ButtonLink';
import type { ApiResource } from '../../hooks/useApiResource';
import { EMPLOYER_JOBS_PATH, jobPath } from '../../jobs/paths';
import { pathOf, type AppLocationState } from '../../navigation/locationState';
import type { Applicant, ApplicationStatus } from '../../types/application';
import type { Job } from '../../types/job';
import type { Page } from '../../types/page';
import pageStyles from '../Page.module.css';
import { ApplicantItem } from './ApplicantItem';
import styles from './JobApplicantsView.module.css';

interface StatusChangeOutcome {
  applicationId: number;
  ok: boolean;
  message: string;
}

interface JobApplicantsViewProps {
  job: Job;
  applicants: ApiResource<Page<Applicant>>;
  page: number;
}

/**
 * The applicants of one of the employer's jobs, newest first, with their
 * cover letters and résumé links, and a status control for each application.
 */
export function JobApplicantsView({ job, applicants, page }: JobApplicantsViewProps) {
  const location = useLocation();
  const { authorized } = useAuthorizedRequest();
  const [pendingId, setPendingId] = useState<number | null>(null);
  // The result of the last status change, announced or shown next to the application.
  const [outcome, setOutcome] = useState<StatusChangeOutcome | null>(null);
  const linkState: AppLocationState = { from: pathOf(location) };
  const isClosed = job.status === 'Closed';

  async function changeStatus(applicant: Applicant, status: ApplicationStatus) {
    if (pendingId !== null) {
      return;
    }
    if (status === applicant.status) {
      setOutcome({
        applicationId: applicant.id,
        ok: true,
        message: statusUnchangedMessage(applicant.candidateEmail, status),
      });
      return;
    }
    setPendingId(applicant.id);
    setOutcome(null);
    try {
      const updated = await authorized((accessToken) =>
        updateApplicationStatus(applicant.id, status, accessToken),
      );
      applicants.updateData((current) => ({
        ...current,
        items: current.items.map((item) =>
          item.id === updated.id ? { ...item, ...updated } : item,
        ),
      }));
      setOutcome({
        applicationId: applicant.id,
        ok: true,
        message: statusUpdatedMessage(applicant.candidateEmail, updated.status),
      });
    } catch (error) {
      setOutcome({ applicationId: applicant.id, ok: false, message: errorMessage(error) });
    } finally {
      setPendingId(null);
    }
  }

  return (
    <Container className={pageStyles.page}>
      <PageHeader
        before={<BackLink to={EMPLOYER_JOBS_PATH}>Back to my jobs</BackLink>}
        title={`Applicants for “${job.title}”`}
        description={
          <span className={styles.jobMeta}>
            <span>
              {job.companyName}
              <span aria-hidden="true"> · </span>
              <span className="visually-hidden">, </span>
              {job.location}
            </span>
            <JobStatusBadge status={job.status} />
          </span>
        }
        actions={
          <ButtonLink to={jobPath(job.id)} state={linkState} variant="secondary">
            View job posting
          </ButtonLink>
        }
      />
      {isClosed && (
        <Alert variant="info" announce={false} className={styles.notice}>
          {CLOSED_JOB_APPLICATIONS_NOTICE}
        </Alert>
      )}
      <PagedListSection
        title="Applications"
        focusKey={String(page)}
        state={applicants.state}
        onRetry={applicants.reload}
        noun={{ singular: 'application', plural: 'applications' }}
        requestedPage={page}
        pathForPage={(target) => jobApplicantsPagePath(job.id, target)}
        paginationLabel="Applications pages"
        messages={
          // A persistent live region, so that status changes are announced.
          <div aria-live="polite" className={pageStyles.messages}>
            {outcome?.ok && (
              <Alert variant="success" announce={false}>
                {outcome.message}
              </Alert>
            )}
          </div>
        }
        renderItems={(items) => (
          <ul className={pageStyles.cardList}>
            {items.map((applicant) => (
              <li key={applicant.id}>
                <ApplicantItem
                  applicant={applicant}
                  isUpdating={pendingId === applicant.id}
                  statusError={
                    outcome && !outcome.ok && outcome.applicationId === applicant.id
                      ? outcome.message
                      : undefined
                  }
                  onUpdateStatus={(selected, status) => {
                    void changeStatus(selected, status);
                  }}
                />
              </li>
            ))}
          </ul>
        )}
        empty={
          <EmptyState
            headingLevel={3}
            title="No applications yet"
            description={
              isClosed
                ? 'This job was closed before any candidate applied.'
                : 'Candidates who apply for this job will be listed here, newest first.'
            }
          />
        }
      />
    </Container>
  );
}
