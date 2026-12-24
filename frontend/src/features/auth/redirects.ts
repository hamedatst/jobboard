import type { Location } from 'react-router';

import { HOME_PATH, LOGIN_PATH, REGISTER_PATH } from '../../app/paths';
import { isRecord } from '../../utils/isRecord';

/** Messages the login page shows after a navigation. */
export type LoginNotice = 'account-created';

/**
 * History state to give back to the page the user returns to after signing in: the list that
 * page was opened from, so that its back link still leads to the same results and filters.
 */
export interface ReturnState {
  from: string;
}

/** History state understood by the login and registration pages. */
export interface AuthNavigationState {
  /** Where to continue after signing in (an in-app path). */
  from?: string;
  /** History state for that page, kept while moving between sign-in and registration. */
  returnState?: ReturnState;
  notice?: LoginNotice;
}

const AUTH_PAGES = [LOGIN_PATH, REGISTER_PATH];

function isInAppPath(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.startsWith('/') &&
    !value.startsWith('//') &&
    !value.startsWith('/\\')
  );
}

function readReturnState(state: unknown): ReturnState | undefined {
  const from = isRecord(state) ? state.from : undefined;
  return isInAppPath(from) ? { from } : undefined;
}

/** State that brings the user back to `location` (and the list it came from) after signing in. */
export function returnTo(location: Location): AuthNavigationState {
  const target: AuthNavigationState = {
    from: `${location.pathname}${location.search}${location.hash}`,
  };
  const returnState = readReturnState(location.state);
  if (returnState) {
    target.returnState = returnState;
  }
  return target;
}

/** Reads untrusted history state; only same-app paths are accepted as redirect targets. */
export function readAuthNavigationState(state: unknown): {
  from: string;
  returnState: ReturnState | undefined;
  notice: LoginNotice | null;
} {
  if (!isRecord(state)) {
    return { from: HOME_PATH, returnState: undefined, notice: null };
  }
  const { from, notice } = state;
  const isSafePath =
    isInAppPath(from) && !AUTH_PAGES.some((page) => from === page || from.startsWith(`${page}?`));
  return {
    from: isSafePath ? from : HOME_PATH,
    // Only meaningful for the page it was captured on.
    returnState: isSafePath ? readReturnState(state.returnState) : undefined,
    notice: notice === 'account-created' ? notice : null,
  };
}

/** Navigation state that carries the return target on to the other authentication page. */
export function forwardReturn({
  from,
  returnState,
}: {
  from: string;
  returnState: ReturnState | undefined;
}): AuthNavigationState {
  return returnState ? { from, returnState } : { from };
}
