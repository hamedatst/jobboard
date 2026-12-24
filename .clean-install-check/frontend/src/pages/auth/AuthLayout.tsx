import type { ReactNode } from 'react';

import { Container } from '../../components/layout/Container';
import styles from './AuthLayout.module.css';

interface AuthLayoutProps {
  title: string;
  description: string;
  children: ReactNode;
  /** Link to the alternative action, e.g. "Already have an account? Log in". */
  footer: ReactNode;
}

/** Centered card shared by the login and registration pages. */
export function AuthLayout({ title, description, children, footer }: AuthLayoutProps) {
  return (
    <Container className={styles.wrapper}>
      <div className={styles.card}>
        <header className={styles.header}>
          <h1 className={styles.title}>{title}</h1>
          <p className={styles.description}>{description}</p>
        </header>
        {children}
        <p className={styles.footer}>{footer}</p>
      </div>
    </Container>
  );
}
