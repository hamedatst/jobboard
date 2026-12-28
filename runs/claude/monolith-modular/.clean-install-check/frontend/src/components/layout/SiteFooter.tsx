import { Container } from './Container';
import styles from './SiteFooter.module.css';

const CURRENT_YEAR = new Date().getFullYear();

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <Container>
        <p className={styles.text}>
          © {CURRENT_YEAR} JobBoard · Connecting employers and job seekers.
        </p>
      </Container>
    </footer>
  );
}
