import { ButtonLink } from '../components/ui/Button';
import { SearchIcon } from '../components/ui/icons';
import { PageHeader } from '../components/ui/PageHeader';
import { ServiceStatusPanel } from '../features/service-status/ServiceStatusPanel';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import styles from './HomePage.module.css';

export function HomePage() {
  useDocumentTitle();

  return (
    <div className={styles.page}>
      <PageHeader
        title="Welcome to JobBoard"
        description="JobBoard connects employers who publish job opportunities with candidates looking for their next role."
      />
      <div className={styles.actions}>
        <ButtonLink to="/jobs" icon={<SearchIcon />}>
          Browse jobs
        </ButtonLink>
      </div>
      <ServiceStatusPanel />
    </div>
  );
}
