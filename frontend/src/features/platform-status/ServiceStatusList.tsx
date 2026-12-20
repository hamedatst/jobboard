import { StatusBadge } from '../../components/ui/StatusBadge';
import type { ServiceHealth } from '../../types/health';
import { DATABASE_LABELS, describeService } from './serviceCatalog';
import styles from './ServiceStatusList.module.css';

interface ServiceStatusListProps {
  services: ServiceHealth[];
}

export function ServiceStatusList({ services }: ServiceStatusListProps) {
  return (
    <ul className={styles.list}>
      {services.map((service) => {
        const { label, description } = describeService(service.name);
        const isAvailable = service.status === 'ok';
        return (
          <li key={service.name} className={styles.item}>
            <div className={styles.itemHeader}>
              <h3 className={styles.name}>{label}</h3>
              <StatusBadge
                tone={isAvailable ? 'positive' : 'negative'}
                label={isAvailable ? 'Operational' : 'Unavailable'}
              />
            </div>
            <p className={styles.summary}>{description}</p>
            <p className={styles.database}>
              Database: <strong>{DATABASE_LABELS[service.database]}</strong>
            </p>
          </li>
        );
      })}
    </ul>
  );
}
