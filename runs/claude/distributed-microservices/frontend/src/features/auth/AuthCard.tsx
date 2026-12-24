import { type ReactNode, useId } from 'react';

import styles from './AuthCard.module.css';

interface AuthCardProps {
  title: string;
  description: string;
  /** Messages shown above the form, e.g. a sign-out confirmation. */
  notice?: ReactNode;
  children: ReactNode;
  /** Link to the alternative action (sign in / create account). */
  footer: ReactNode;
}

/** Centred card layout shared by the sign-in and registration pages. */
export function AuthCard({ title, description, notice, children, footer }: AuthCardProps) {
  const headingId = useId();
  return (
    <section className={styles.card} aria-labelledby={headingId}>
      <div className={styles.header}>
        <h1 id={headingId} className={styles.title}>
          {title}
        </h1>
        <p className={styles.description}>{description}</p>
      </div>
      {notice}
      {children}
      <div className={styles.footer}>{footer}</div>
    </section>
  );
}
