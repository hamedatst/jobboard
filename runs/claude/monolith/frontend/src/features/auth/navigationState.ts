import { isRecord } from '../../lib/guards';
import type { UserRole } from '../../types/auth';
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
  /** The page to return to after logging in or registering. */
  from?: string;
  /**
   * The router state of that page, restored on return, e.g. the job search a job page was
   * opened from, so that "Back to jobs" still returns to the same results page and filters.
   */
  fromState?: Record<string, unknown>;
  notice?: LoginNotice;
}

/** The registration page also accepts the account type to preselect, e.g. from the home page. */
export interface RegisterPageState extends LoginPageState {
  accountType?: UserRole;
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

/** Login page state that returns to `location` afterwards, including its router state. */
export function returnTo(location: PathParts & { state: unknown }): LoginPageState {
  const state: LoginPageState = { from: pathOf(location) };
  if (isRecord(location.state)) {
    state.fromState = location.state;
  }
  return state;
}

/** The same return target, to pass on when switching between the login and registration pages. */
export function forwardReturnTarget({
  from,
  fromState,
}: {
  from: string | null;
  fromState: Record<string, unknown> | null;
}): LoginPageState {
  if (from === null) {
    return {};
  }
  return fromState === null ? { from } : { from, fromState };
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
  fromState: Record<string, unknown> | null;
  notice: LoginNotice | null;
} {
  if (!isRecord(state)) {
    return { from: null, fromState: null, notice: null };
  }
  const from = isInternalPath(state.from) ? state.from : null;
  return {
    from,
    fromState: from !== null && isRecord(state.fromState) ? state.fromState : null,
    notice: isLoginNotice(state.notice) ? state.notice : null,
  };
}

/** The account type to preselect on the registration page, or `null` to let the user choose. */
export function readPreselectedAccountType(state: unknown): UserRole | null {
  if (!isRecord(state)) {
    return null;
  }
  const { accountType } = state;
  return accountType === 'Candidate' || accountType === 'Employer' ? accountType : null;
}

export function readAccountPageState(state: unknown): { welcome: boolean } {
  return { welcome: isRecord(state) && state.welcome === true };
}
