import type { RefObject } from 'react';
import { useLocation } from 'react-router';

import { useFocusOnChange } from './useFocusOnChange';

/**
 * Moves keyboard and screen-reader focus to `targetRef` after client-side
 * navigation to another page, as a full page load would. The initial render
 * keeps the browser's default focus.
 */
export function useFocusOnNavigation(targetRef: RefObject<HTMLElement | null>): void {
  const { pathname } = useLocation();
  useFocusOnChange(targetRef, pathname);
}
