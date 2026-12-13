import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { BriefcaseIcon } from '../ui/icons';
import { Container } from './Container';
import styles from './SiteHeader.module.css';

interface SiteHeaderProps {
  /** Navigation shown opposite the brand, e.g. account links. */
  navigation?: ReactNode;
}

export function SiteHeader({ navigation }: SiteHeaderProps) {
  return (
    <header className={styles.header}>
      <Container className={styles.inner}>
        <Link to="/" className={styles.brand}>
          <span className={styles.brandMark}>
            <BriefcaseIcon />
          </span>
          JobBoard
        </Link>
        {navigation}
      </Container>
    </header>
  );
}
