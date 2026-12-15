import { useRef } from 'react';
import { Outlet } from 'react-router';
import { AccountNavigation } from '../../features/auth/AccountNavigation';
import { MainNavigation } from '../../features/auth/MainNavigation';
import { useFocusOnNavigation } from '../../hooks/useFocusOnNavigation';
import { Container } from './Container';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';
import { SkipLink } from './SkipLink';
import styles from './AppLayout.module.css';

const MAIN_CONTENT_ID = 'main-content';

/** Page chrome shared by every route: skip link, header, main landmark, and footer. */
export function AppLayout() {
  const mainRef = useRef<HTMLElement>(null);
  useFocusOnNavigation(mainRef);

  return (
    <div className={styles.shell}>
      <SkipLink targetId={MAIN_CONTENT_ID} />
      <SiteHeader
        navigation={
          <>
            <MainNavigation />
            <AccountNavigation />
          </>
        }
      />
      <main id={MAIN_CONTENT_ID} ref={mainRef} tabIndex={-1} className={styles.main}>
        <Container>
          <Outlet />
        </Container>
      </main>
      <SiteFooter />
    </div>
  );
}
