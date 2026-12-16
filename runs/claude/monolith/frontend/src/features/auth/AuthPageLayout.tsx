import type { ReactNode } from 'react';
import { Card } from '../../components/ui/Card';
import styles from './AuthPageLayout.module.css';

interface AuthPageLayoutProps {
  title: string;
  description: string;
  /** Messages shown above the form, e.g. why the user was asked to log in. */
  notice?: ReactNode;
  /** A link to the alternative action, e.g. from login to registration. */
  footer: ReactNode;
  children: ReactNode;
}

/** Centred, narrow layout shared by the login and registration pages. */
export function AuthPageLayout({
  title,
  description,
  notice,
  footer,
  children,
}: AuthPageLayoutProps) {
  return (
    <div className={styles.page}>
      <div className={styles.intro}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.description}>{description}</p>
      </div>
      {notice}
      <Card className={styles.card}>{children}</Card>
      <p className={styles.footer}>{footer}</p>
    </div>
  );
}
