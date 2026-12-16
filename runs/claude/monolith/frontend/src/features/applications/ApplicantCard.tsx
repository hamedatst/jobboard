import { useEffect, useRef } from 'react';
import { Button } from '../../components/ui/Button';
import { ItemCard } from '../../components/ui/ListSection';
import { Spinner } from '../../components/ui/Spinner';
import { formatDate } from '../../lib/format';
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
  type JobApplicant,
} from '../../types/applications';
import { ApplicationStatusBadge } from './ApplicationStatusBadge';
import {
  STATUS_ACTION_LABELS,
  STATUS_ACTION_VARIANTS,
  STATUS_PENDING_LABELS,
} from './applicationStatus';
import { ResumeLink } from './ResumeLink';
import styles from './ApplicationCard.module.css';

/** A status change being saved. */
export interface PendingStatusChange {
  applicant: JobApplicant;
  status: ApplicationStatus;
}

interface ApplicantCardProps {
  applicant: JobApplicant;
  /** The change being saved on this page, if any; status buttons ignore clicks meanwhile. */
  pending: PendingStatusChange | null;
  onChangeStatus: (applicant: JobApplicant, status: ApplicationStatus) => void;
}

/** One application for an employer's job, with buttons to move it to another status. */
export function ApplicantCard({ applicant, pending, onChangeStatus }: ApplicantCardProps) {
  const isBusy = pending?.applicant.id === applicant.id;
  const targets = APPLICATION_STATUSES.filter((status) => status !== applicant.status);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const wasBusy = useRef(false);

  // After a change, the button that was used gives way to the button for the previous status.
  // Keep keyboard focus on this application instead of losing it to the page.
  useEffect(() => {
    if (wasBusy.current && !isBusy) {
      const active = document.activeElement;
      if (active === null || active === document.body) {
        headingRef.current?.focus();
      }
    }
    wasBusy.current = isBusy;
  }, [isBusy]);

  return (
    <ItemCard>
      <div className={styles.heading}>
        <h3 ref={headingRef} tabIndex={-1} className={styles.title}>
          <a href={`mailto:${applicant.candidateEmail}`}>{applicant.candidateEmail}</a>
        </h3>
        <ApplicationStatusBadge status={applicant.status} />
      </div>
      <p className={styles.meta}>
        Applied on <time dateTime={applicant.createdAt}>{formatDate(applicant.createdAt)}</time>
      </p>
      <div className={styles.coverLetterBlock}>
        <h4 className={styles.subTitle}>Cover letter</h4>
        <p className={styles.coverLetter}>{applicant.coverLetter}</p>
      </div>
      <ResumeLink url={applicant.resumeUrl} />
      <div className={styles.actions}>
        {targets.map((status) => {
          const isSaving = isBusy && pending.status === status;
          const label = isSaving ? STATUS_PENDING_LABELS[status] : STATUS_ACTION_LABELS[status];
          return (
            <Button
              key={status}
              variant={STATUS_ACTION_VARIANTS[status]}
              aria-disabled={pending !== null || undefined}
              icon={isSaving ? <Spinner /> : undefined}
              aria-label={`${label}: application from ${applicant.candidateEmail}`}
              onClick={() => {
                onChangeStatus(applicant, status);
              }}
            >
              {label}
            </Button>
          );
        })}
      </div>
    </ItemCard>
  );
}
