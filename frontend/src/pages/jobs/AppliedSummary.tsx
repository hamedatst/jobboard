import { useEffect, useRef } from 'react';

import {
  APPLICATION_SUBMITTED_NOTICE,
  CANDIDATE_STATUS_DESCRIPTIONS,
} from '../../applications/messages';
import { MY_APPLICATIONS_PATH } from '../../applications/paths';
import { ApplicationStatusBadge } from '../../components/applications/ApplicationStatusBadge';
import { Alert } from '../../components/feedback/Alert';
import { Panel } from '../../components/layout/Panel';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { DescriptionItem, DescriptionList } from '../../components/ui/DescriptionList';
import type { Application } from '../../types/application';
import { formatDate } from '../../utils/format';
import styles from './AppliedSummary.module.css';

interface AppliedSummaryProps {
  application: Application;
  /** The candidate has just submitted the application on this page. */
  justSubmitted: boolean;
}

/** The candidate's existing application for the job: date, status and what it means. */
export function AppliedSummary({ application, justSubmitted }: AppliedSummaryProps) {
  const noticeRef = useRef<HTMLDivElement>(null);
  // The form, which had the focus, is gone: move focus to the confirmation.
  useEffect(() => {
    if (justSubmitted) {
      noticeRef.current?.focus();
    }
  }, [justSubmitted]);

  return (
    <Panel title="Your application">
      {justSubmitted ? (
        <Alert variant="success" ref={noticeRef}>
          {APPLICATION_SUBMITTED_NOTICE}
        </Alert>
      ) : (
        <p>You have already applied for this job.</p>
      )}
      <DescriptionList>
        <DescriptionItem term="Applied">
          <time dateTime={application.createdAt}>{formatDate(application.createdAt)}</time>
        </DescriptionItem>
        <DescriptionItem term="Status">
          <ApplicationStatusBadge status={application.status} />
          <p className={styles.statusDescription}>
            {CANDIDATE_STATUS_DESCRIPTIONS[application.status]}
          </p>
        </DescriptionItem>
      </DescriptionList>
      <ButtonLink to={MY_APPLICATIONS_PATH} variant="secondary" fullWidth>
        View my applications
      </ButtonLink>
    </Panel>
  );
}
