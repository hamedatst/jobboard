import styles from './SkipLink.module.css';

/** Lets keyboard users bypass the site header; visible only while focused. */
export function SkipLink({ targetId }: { targetId: string }) {
  return (
    <a className={styles.skipLink} href={`#${targetId}`}>
      Skip to main content
    </a>
  );
}
