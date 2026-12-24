import { Outlet, ScrollRestoration } from 'react-router';

import { SessionEndedNotice } from '../../features/auth/SessionEndedNotice';
import { MAIN_CONTENT_ID } from '../../utils/focus';
import styles from './AppLayout.module.css';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';
import { SkipLink } from './SkipLink';
import { useRouteFocus } from './useRouteFocus';

/** Page shell shared by every route: skip link, header, main landmark and footer. */
export function AppLayout() {
  useRouteFocus();
  return (
    <div className={styles.shell}>
      <SkipLink targetId={MAIN_CONTENT_ID} />
      <SiteHeader />
      <main id={MAIN_CONTENT_ID} className={styles.main} tabIndex={-1}>
        <div className={styles.container}>
          <SessionEndedNotice />
          <Outlet />
        </div>
      </main>
      <SiteFooter />
      <ScrollRestoration />
    </div>
  );
}
