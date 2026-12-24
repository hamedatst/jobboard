import { useEffect, useRef } from 'react';
import { Outlet, ScrollRestoration, useLocation } from 'react-router';

import { useFocusOnNavigation } from '../../hooks/useFocusOnNavigation';
import { readNotice } from '../../navigation/locationState';
import styles from './AppLayout.module.css';
import { RouteNotice } from './RouteNotice';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';
import { SkipLink } from './SkipLink';

const MAIN_CONTENT_ID = 'main-content';

/**
 * Page frame shared by every route: skip link, header, main landmark with an
 * optional navigation notice, and footer.
 */
export function AppLayout() {
  const mainRef = useRef<HTMLElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const hasNotice = readNotice(location.state) !== undefined;

  useFocusOnNavigation(mainRef);

  // A new notice (e.g. after logging in or out) receives focus so that it is
  // announced; this runs after the focus move to the main content above.
  useEffect(() => {
    if (hasNotice) {
      noticeRef.current?.focus();
    }
  }, [hasNotice, location.key]);

  return (
    <div className={styles.shell}>
      <SkipLink targetId={MAIN_CONTENT_ID} />
      <SiteHeader />
      <main id={MAIN_CONTENT_ID} ref={mainRef} tabIndex={-1} className={styles.main}>
        <RouteNotice
          ref={noticeRef}
          onDismiss={() => {
            mainRef.current?.focus();
          }}
        />
        <Outlet />
      </main>
      <SiteFooter />
      <ScrollRestoration />
    </div>
  );
}
