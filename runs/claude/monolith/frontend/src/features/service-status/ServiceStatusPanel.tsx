import { useId } from 'react';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { RefreshIcon } from '../../components/ui/icons';
import { StatusBadge } from '../../components/ui/StatusBadge';
import {
  CHECKING_INDICATOR,
  describeProblem,
  indicatorFor,
  summarizeHealth,
  type StatusIndicator,
} from './serviceStatusText';
import { useServiceHealth, type ServiceHealthState } from './useServiceHealth';
import styles from './ServiceStatusPanel.module.css';

const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' });

function ComponentStatusRow({ name, indicator }: { name: string; indicator: StatusIndicator }) {
  return (
    <div className={styles.component}>
      <dt className={styles.componentName}>{name}</dt>
      <dd>
        <StatusBadge tone={indicator.tone} label={indicator.label} />
      </dd>
    </div>
  );
}

function StatusSummary({ state }: { state: ServiceHealthState }) {
  if (state.status === 'checking') {
    return <>Checking service status…</>;
  }
  return (
    <>
      {summarizeHealth(state.health)} Last checked at{' '}
      <time dateTime={state.checkedAt.toISOString()}>{timeFormat.format(state.checkedAt)}</time>.
    </>
  );
}

/** Shows whether the API and its database are reachable, with a manual re-check. */
export function ServiceStatusPanel() {
  const { state, refresh } = useServiceHealth();
  const headingId = useId();
  const isChecking = state.status === 'checking';
  const problem = isChecking ? null : describeProblem(state.health);

  return (
    <Card aria-labelledby={headingId} aria-busy={isChecking} className={styles.panel}>
      <div className={styles.header}>
        <div className={styles.heading}>
          <h2 id={headingId} className={styles.title}>
            Service status
          </h2>
          <p className={styles.description}>
            Live connectivity of the JobBoard API and its database.
          </p>
        </div>
        <Button variant="secondary" icon={<RefreshIcon />} onClick={refresh}>
          Check again
        </Button>
      </div>

      <dl className={styles.components}>
        <ComponentStatusRow
          name="API"
          indicator={isChecking ? CHECKING_INDICATOR : indicatorFor(state.health.api)}
        />
        <ComponentStatusRow
          name="Database"
          indicator={isChecking ? CHECKING_INDICATOR : indicatorFor(state.health.database)}
        />
      </dl>

      {problem ? (
        <Alert tone={problem.tone} title={problem.title}>
          <p>{problem.guidance}</p>
        </Alert>
      ) : null}

      <p role="status" className={styles.summary}>
        <StatusSummary state={state} />
      </p>
    </Card>
  );
}
