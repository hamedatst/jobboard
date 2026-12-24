import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';

import { MAIN_CONTENT_ID } from '../../utils/focus';

/**
 * Moves keyboard focus to the main landmark when another page is shown, as a full page load
 * would. Keyboard and screen reader users then continue from the new page instead of from the
 * activated link, which may no longer exist.
 *
 * Only path changes count: when the query string changes (pagination, a new search) the page
 * itself moves focus to the updated list. Focus a page has already placed inside the main
 * landmark is left alone.
 */
export function useRouteFocus(): void {
  const { pathname } = useLocation();
  const shownPath = useRef(pathname);

  useEffect(() => {
    if (shownPath.current === pathname) {
      return; // the first page, or a change of query string only
    }
    shownPath.current = pathname;
    const main = document.getElementById(MAIN_CONTENT_ID);
    if (main && !main.contains(document.activeElement)) {
      // Scrolling is left to the router's scroll restoration.
      main.focus({ preventScroll: true });
    }
  }, [pathname]);
}
