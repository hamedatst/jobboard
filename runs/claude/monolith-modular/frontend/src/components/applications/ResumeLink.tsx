import { isHttpUrl } from '../../utils/url';
import styles from './ResumeLink.module.css';

interface ResumeLinkProps {
  url: string;
}

/**
 * A candidate's résumé link, opened in a new tab without giving the target
 * page access to JobBoard (`noopener noreferrer`). Only web addresses become
 * links; anything else (which the API refuses) is shown as plain text.
 */
export function ResumeLink({ url }: ResumeLinkProps) {
  if (!isHttpUrl(url)) {
    return <span className={styles.url}>{url}</span>;
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={styles.link}
      aria-label={`${url} (opens in a new tab)`}
    >
      <span className={styles.url}>{url}</span>
      <svg
        className={styles.icon}
        viewBox="0 0 20 20"
        fill="currentColor"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M11 3a1 1 0 1 0 0 2h2.59l-6.3 6.3a1 1 0 1 0 1.42 1.4L15 6.42V9a1 1 0 1 0 2 0V4a1 1 0 0 0-1-1h-5Z" />
        <path d="M5 5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-3a1 1 0 1 0-2 0v3H5V7h3a1 1 0 0 0 0-2H5Z" />
      </svg>
    </a>
  );
}
