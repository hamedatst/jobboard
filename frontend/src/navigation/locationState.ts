import type { Location } from 'react-router';

/**
 * Data passed between pages in the router's location state:
 * - `from`: the internal path to return to after logging in;
 * - `notice`: a one-off success message shown by the layout on the next page;
 * - `loginRequired`: set when a protected page redirected to the login page.
 */
export interface AppLocationState {
  from?: string;
  notice?: string;
  loginRequired?: boolean;
}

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

/** The internal path to return to after logging in (never an external URL). */
export function redirectTarget(state: unknown, fallback = '/'): string {
  const from = readString(state, 'from');
  return from !== undefined && isInternalPath(from) ? from : fallback;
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
