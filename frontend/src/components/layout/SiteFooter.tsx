import { Container } from './Container';
import styles from './SiteFooter.module.css';

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <Container>
        <p>JobBoard — connecting employers with candidates.</p>
      </Container>
    </footer>
  );
}
