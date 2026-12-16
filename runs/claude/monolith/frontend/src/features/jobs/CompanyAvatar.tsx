import { classNames } from '../../lib/classNames';
import styles from './CompanyAvatar.module.css';

/** The first letter of a company name, used as a decorative placeholder logo. */
export function CompanyAvatar({ name, size = 'md' }: { name: string; size?: 'md' | 'lg' }) {
  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase() ?? '';
  return (
    <span className={classNames(styles.avatar, styles[size])} aria-hidden="true">
      {initial}
    </span>
  );
}
