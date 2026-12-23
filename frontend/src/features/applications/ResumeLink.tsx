import { ExternalLinkIcon, FileTextIcon } from '../../components/ui/icons';
import styles from './ResumeLink.module.css';
import { isHttpUrl } from './applicationValidation';

interface ResumeLinkProps {
  url: string;
  /** Whose résumé it is, added to the accessible name when several are listed. */
  ownerName?: string;
}

/**
 * Opens a résumé link in a new tab. Only http(s) links become clickable (the API accepts
 * nothing else); anything unexpected is shown as plain text.
 */
export function ResumeLink({ url, ownerName }: ResumeLinkProps) {
  if (!isHttpUrl(url)) {
    return <p className={styles.plain}>{url}</p>;
  }
  const label = ownerName ? `View résumé of ${ownerName}` : 'View résumé';
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={styles.link}
      aria-label={`${label} (opens in a new tab)`}
    >
      <FileTextIcon className={styles.icon} />
      View résumé
      <ExternalLinkIcon className={styles.icon} />
    </a>
  );
}
