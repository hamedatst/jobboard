import { useRef } from 'react';
import { Outlet, ScrollRestoration } from 'react-router';

import { useFocusOnNavigation } from '../../hooks/useFocusOnNavigation';
import styles from './AppLayout.module.css';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';
import { SkipLink } from './SkipLink';

const MAIN_CONTENT_ID = 'main-content';

/** Page frame shared by every route: skip link, header, main landmark, footer. */
export function AppLayout() {
  const mainRef = useRef<HTMLElement>(null);
  useFocusOnNavigation(mainRef);

  return (
    <div className={styles.shell}>
      <SkipLink targetId={MAIN_CONTENT_ID} />
      <SiteHeader />
      <main id={MAIN_CONTENT_ID} ref={mainRef} tabIndex={-1} className={styles.main}>
        <Outlet />
      </main>
      <SiteFooter />
      <ScrollRestoration />
    </div>
  );
}
