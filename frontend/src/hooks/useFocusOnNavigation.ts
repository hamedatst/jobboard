import { useEffect, useRef, type RefObject } from 'react';
import { useLocation } from 'react-router';

/**
 * Moves keyboard and screen-reader focus to `targetRef` after client-side
 * navigation, as a full page load would. The initial render keeps the
 * browser's default focus.
 */
export function useFocusOnNavigation(targetRef: RefObject<HTMLElement | null>): void {
  const { pathname } = useLocation();
  const previousPathname = useRef(pathname);

  useEffect(() => {
    if (previousPathname.current === pathname) {
      return;
    }
    previousPathname.current = pathname;
    targetRef.current?.focus();
  }, [pathname, targetRef]);
}
