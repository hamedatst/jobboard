import { useEffect, useRef, type RefObject } from 'react';
import { useLocation } from 'react-router';

/**
 * Moves focus to the given element after client-side navigation, so keyboard and
 * screen-reader users start at the new page content. The initial page load is untouched.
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
