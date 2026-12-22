import type { Location } from 'react-router';

import { isRecord } from '../../utils/isRecord';

/** Messages the login page shows after a navigation. */
export type LoginNotice = 'account-created';

/** History state understood by the login and registration pages. */
export interface AuthNavigationState {
  /** Where to continue after signing in (an in-app path). */
  from?: string;
  notice?: LoginNotice;
}

const AUTH_PAGES = ['/login', '/register'];

/** State that brings the user back to `location` after signing in. */
export function returnTo(location: Location): AuthNavigationState {
  return { from: `${location.pathname}${location.search}${location.hash}` };
}

/** Reads untrusted history state; only same-app paths are accepted as redirect targets. */
export function readAuthNavigationState(state: unknown): {
  from: string;
  notice: LoginNotice | null;
} {
  if (!isRecord(state)) {
    return { from: '/', notice: null };
  }
  const { from, notice } = state;
  const isSafePath =
    typeof from === 'string' &&
    from.startsWith('/') &&
    !from.startsWith('//') &&
    !from.startsWith('/\\') &&
    !AUTH_PAGES.some((page) => from === page || from.startsWith(`${page}?`));
  return {
    from: isSafePath ? from : '/',
    notice: notice === 'account-created' ? notice : null,
  };
}
