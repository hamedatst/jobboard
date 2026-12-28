import type { Location } from 'react-router';

/**
 * Data passed between pages in the router's location state:
 * - `from`: the internal path of the page this one was opened from. Job details
 *   use it for their back link (e.g. to the search results with their filters
 *   and page); the login and registration pages return to it afterwards;
 * - `fromState`: on the login and registration pages, the `from` of the page to
 *   return to, so that it is restored on return (otherwise a job opened from the
 *   search results would lose its way back to them after logging in);
 * - `notice`: a one-off success message shown by the layout on the next page;
 * - `loginRequired`: set when a protected page redirected to the login page.
 */
export interface AppLocationState {
  from?: string;
  fromState?: ReturnPageState;
  notice?: string;
  loginRequired?: boolean;
}

/** The part of a page's location state that is restored when the user returns to it. */
export interface ReturnPageState {
  from: string;
}

type LocationWithState = Pick<Location, 'pathname' | 'search' | 'hash' | 'state'>;

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

function readString(state: unknown, key: keyof AppLocationState): string | undefined {
  if (!isObject(state) || !(key in state)) {
    return undefined;
  }
  const value: unknown = Reflect.get(state, key);
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/** True for application paths such as `/jobs?page=2`; false for external URLs. */
export function isInternalPath(path: string): boolean {
  return path.startsWith('/') && !path.startsWith('//') && !path.startsWith('/\\');
}

/** The internal path stored in `from`, if there is one (never an external URL). */
function readFrom(state: unknown): string | undefined {
  const from = readString(state, 'from');
  return from !== undefined && isInternalPath(from) ? from : undefined;
}

/** The internal path to return to after logging in (never an external URL). */
export function redirectTarget(state: unknown, fallback = '/'): string {
  return readFrom(state) ?? fallback;
}

/**
 * The location state to give the redirect target of the login or registration
 * page: where that page had been opened from, if known (see `returnStateFor`).
 */
export function redirectTargetState(state: unknown): AppLocationState {
  const origin = isObject(state) ? readFrom(Reflect.get(state, 'fromState')) : undefined;
  return origin === undefined ? {} : { from: origin };
}

/**
 * State for a link from the page at `location` to the login or registration
 * page: return to this page afterwards, together with where it was opened from.
 */
export function returnStateFor(location: LocationWithState): AppLocationState {
  const origin = readFrom(location.state);
  const state: AppLocationState = { from: pathOf(location) };
  if (origin !== undefined) {
    state.fromState = { from: origin };
  }
  return state;
}

/**
 * The return information of a login or registration page's state, to pass on
 * when switching between the two pages.
 */
export function forwardedReturnState(state: unknown): AppLocationState {
  const forwarded: AppLocationState = { from: redirectTarget(state) };
  const { from: origin } = redirectTargetState(state);
  if (origin !== undefined) {
    forwarded.fromState = { from: origin };
  }
  return forwarded;
}

export function readNotice(state: unknown): string | undefined {
  return readString(state, 'notice');
}

export function isLoginRequired(state: unknown): boolean {
  return isObject(state) && 'loginRequired' in state && state.loginRequired === true;
}

/** Path, query and fragment of a location, e.g. `/jobs?page=2`. */
export function pathOf(location: Pick<Location, 'pathname' | 'search' | 'hash'>): string {
  return `${location.pathname}${location.search}${location.hash}`;
}
