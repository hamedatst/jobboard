import { Link } from 'react-router';

import { BrandMark } from '../brand/BrandMark';
import { AccountNav } from './AccountNav';
import { Container } from './Container';
import styles from './SiteHeader.module.css';

export function SiteHeader() {
  return (
    <header className={styles.header}>
      <Container className={styles.inner}>
        <Link to="/" className={styles.brand}>
          <BrandMark className={styles.brandMark} />
          <span>JobBoard</span>
        </Link>
        <AccountNav />
      </Container>
    </header>
  );
}
