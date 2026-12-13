import type { SessionEndReason } from './authContext';

/*
 * Router state passed to the login and account pages. It is read defensively because
 * `location.state` is untyped and survives reloads through the browser history.
 */

/** Where users land after logging in when they were not sent to the login page from elsewhere. */
export const DEFAULT_PATH_AFTER_LOGIN = '/account';

/** Why the login page is shown, beyond a plain visit. */
export type LoginNotice = SessionEndReason | 'account-created';

export interface LoginPageState {
  /** The protected page to return to after logging in. */
  from?: string;
  notice?: LoginNotice;
}

export interface AccountPageState {
  /** Set right after registration to welcome the new user. */
  welcome?: boolean;
}

interface PathParts {
  pathname: string;
  search: string;
  hash: string;
}

export function pathOf({ pathname, search, hash }: PathParts): string {
  return `${pathname}${search}${hash}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isLoginNotice(value: unknown): value is LoginNotice {
  return value === 'logged-out' || value === 'expired' || value === 'account-created';
}

/** Only same-application paths are accepted as redirect targets. */
function isInternalPath(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//');
}

export function readLoginPageState(state: unknown): {
  from: string | null;
  notice: LoginNotice | null;
} {
  if (!isRecord(state)) {
    return { from: null, notice: null };
  }
  return {
    from: isInternalPath(state.from) ? state.from : null,
    notice: isLoginNotice(state.notice) ? state.notice : null,
  };
}

export function readAccountPageState(state: unknown): { welcome: boolean } {
  return { welcome: isRecord(state) && state.welcome === true };
}
