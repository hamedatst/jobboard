import { useId } from 'react';

import { useServiceHealth } from '../../hooks/useServiceHealth';
import type { Availability, ServiceHealth } from '../../types/health';
import { classNames } from '../../utils/classNames';
import type { AlertVariant } from '../feedback/Alert';
import { StatusIcon } from '../feedback/StatusIcon';
import { Button } from '../ui/Button';
import { Spinner } from '../ui/Spinner';
import styles from './ServiceStatus.module.css';

interface Summary {
  variant: AlertVariant;
  title: string;
  description: string;
}

const AVAILABILITY: Record<Availability, { label: string; variant: AlertVariant }> = {
  available: { label: 'Available', variant: 'success' },
  unavailable: { label: 'Unavailable', variant: 'error' },
  unknown: { label: 'Unknown', variant: 'info' },
};

function summarize({ backend, database }: ServiceHealth): Summary {
  if (backend === 'available' && database === 'available') {
    return {
      variant: 'success',
      title: 'All systems operational',
      description: 'The JobBoard service and its database are available.',
    };
  }
  if (backend === 'available') {
    return {
      variant: 'error',
      title: 'Database unavailable',
      description:
        'The JobBoard service is running, but its database cannot be reached. Logging in and other features are temporarily unavailable.',
    };
  }
  if (backend === 'unavailable') {
    return {
      variant: 'error',
      title: 'Service unavailable',
      description:
        'The JobBoard service cannot be reached at the moment. Please try again shortly.',
    };
  }
  return {
    variant: 'info',
    title: 'Status unknown',
    description: 'The service returned an unexpected response to the health check.',
  };
}

const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' });

function AvailabilityValue({ availability }: { availability: Availability }) {
  const { label, variant } = AVAILABILITY[availability];
  return (
    <span className={classNames(styles.value, styles[variant])}>
      <StatusIcon variant={variant} className={styles.valueIcon} />
      {label}
    </span>
  );
}

/**
 * Current result of the backend health check (`GET /api/health`): overall
 * summary, backend and database availability and the time of the last check.
 * Checked on display, every 30 seconds and on request. Changes of the result
 * are announced politely; the check time is not.
 */
export function ServiceStatus() {
  const { report, isChecking, refresh } = useServiceHealth();
  const headingId = useId();
  const summary = report && summarize(report);

  return (
    <section aria-labelledby={headingId} className={styles.panel}>
      <div className={styles.header}>
        <h2 id={headingId} className={styles.heading}>
          Service status
        </h2>
        <Button variant="secondary" isLoading={isChecking} onClick={refresh}>
          Check again
        </Button>
      </div>

      <div aria-live="polite" aria-atomic="true" className={styles.result}>
        {report && summary ? (
          <>
            <p className={classNames(styles.summary, styles[summary.variant])}>
              <StatusIcon variant={summary.variant} className={styles.summaryIcon} />
              <span>{summary.title}</span>
            </p>
            <p className={styles.description}>{summary.description}</p>
            <dl className={styles.components}>
              <div className={styles.component}>
                <dt>Backend</dt>
                <dd>
                  <AvailabilityValue availability={report.backend} />
                </dd>
              </div>
              <div className={styles.component}>
                <dt>Database</dt>
                <dd>
                  <AvailabilityValue availability={report.database} />
                </dd>
              </div>
            </dl>
          </>
        ) : (
          <p className={styles.checking}>
            <Spinner />
            <span>Checking the service status…</span>
          </p>
        )}
      </div>

      {report && (
        <p className={styles.checkedAt}>
          Last checked at{' '}
          <time dateTime={report.checkedAt.toISOString()}>
            {timeFormat.format(report.checkedAt)}
          </time>
        </p>
      )}
    </section>
  );
}
