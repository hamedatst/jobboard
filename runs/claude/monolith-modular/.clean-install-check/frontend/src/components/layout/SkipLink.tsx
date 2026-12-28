import styles from './SkipLink.module.css';

interface SkipLinkProps {
  targetId: string;
}

/** First focusable element: lets keyboard users bypass the site header. */
export function SkipLink({ targetId }: SkipLinkProps) {
  return (
    <a className={styles.skipLink} href={`#${targetId}`}>
      Skip to main content
    </a>
  );
}
