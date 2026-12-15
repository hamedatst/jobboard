import { FileTextIcon } from '../../components/ui/icons';
import { isHttpUrl } from './applicationValidation';
import styles from './ResumeLink.module.css';

/** An external link to a résumé; only http(s) addresses are ever rendered as links. */
export function ResumeLink({ url, label = 'View résumé' }: { url: string | null; label?: string }) {
  if (url === null || !isHttpUrl(url)) {
    return <p className={styles.none}>No résumé link provided.</p>;
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={styles.link}
      aria-label={`${label} (opens in a new tab)`}
    >
      <FileTextIcon className={styles.icon} />
      {label}
    </a>
  );
}
