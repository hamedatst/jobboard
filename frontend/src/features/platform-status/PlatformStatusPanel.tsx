import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { LoadingIndicator } from '../../components/ui/LoadingIndicator';
import { formatTime } from '../../utils/formatTime';
import styles from './PlatformStatusPanel.module.css';
import { ServiceStatusList } from './ServiceStatusList';
import { type PlatformHealthState, usePlatformHealth } from './usePlatformHealth';

/** Shows whether the platform's services are reachable, as reported by the API gateway. */
export function PlatformStatusPanel() {
  const { state, isChecking, refresh } = usePlatformHealth();

  return (
    <section className={styles.panel} aria-labelledby="platform-status-title">
      <div className={styles.header}>
        <div>
          <h2 id="platform-status-title" className={styles.title}>
            Platform status
          </h2>
          <p className={styles.description}>Live availability of the JobBoard services.</p>
        </div>
        <Button
          variant="secondary"
          onClick={refresh}
          isLoading={isChecking}
          loadingText="Checking…"
        >
          Check again
        </Button>
      </div>
      <PlatformStatusResult state={state} />
    </section>
  );
}

function PlatformStatusResult({ state }: { state: PlatformHealthState }) {
  switch (state.status) {
    case 'loading':
      return <LoadingIndicator label="Checking platform status…" />;
    case 'error':
      return (
        <div className={styles.result}>
          <Alert tone="error" title="Status unavailable">
            We couldn’t reach JobBoard. Check your connection and try again.
          </Alert>
          <CheckedAt date={state.checkedAt} />
        </div>
      );
    case 'success': {
      const isHealthy = state.health.status === 'ok';
      return (
        <div className={styles.result}>
          {isHealthy ? (
            <Alert tone="success" title="All services are operational" />
          ) : (
            <Alert tone="warning" title="Some services are unavailable">
              Parts of JobBoard may not work until the affected services recover.
            </Alert>
          )}
          <ServiceStatusList services={state.health.services} />
          <CheckedAt date={state.checkedAt} />
        </div>
      );
    }
  }
}

function CheckedAt({ date }: { date: Date }) {
  return (
    <p className={styles.checkedAt}>
      Last checked at <time dateTime={date.toISOString()}>{formatTime(date)}</time>
    </p>
  );
}
