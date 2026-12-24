import { PageHeader } from '../components/layout/PageHeader';
import { PlatformStatusPanel } from '../features/platform-status/PlatformStatusPanel';
import { pageTitle } from '../utils/pageTitle';
import styles from './StatusPage.module.css';

/** Availability of the platform's services, linked from the footer. */
export function StatusPage() {
  return (
    <div className={styles.page}>
      <title>{pageTitle('System status')}</title>
      <PageHeader
        title="System status"
        description="Whether JobBoard’s services are currently reachable. If something is unavailable, try again in a few minutes."
      />
      <PlatformStatusPanel />
    </div>
  );
}
