import type { ReactNode } from 'react';

import { Container } from '../layout/Container';
import styles from './PageMessage.module.css';

interface PageMessageProps {
  title: string;
  description: string;
  action: ReactNode;
}

/** Full-page message (e.g. not found, unexpected error) with a way forward. */
export function PageMessage({ title, description, action }: PageMessageProps) {
  return (
    <Container className={styles.wrapper}>
      <section className={styles.panel}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.description}>{description}</p>
        <div className={styles.action}>{action}</div>
      </section>
    </Container>
  );
}
