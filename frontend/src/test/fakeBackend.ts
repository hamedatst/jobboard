import { vi } from 'vitest';

import { isJsonObject } from '../api/decode';
import { SESSION_STORAGE_KEY } from '../auth/sessionStore';
import { ROLES, type Role } from '../types/user';

/**
 * In-memory stand-in for the backend (health and account endpoints), installed
 * as the global `fetch`. Responses mirror the real API contract (status codes
 * and bodies), so tests exercise the real API client. The test setup installs
 * a fresh instance before every test, so no test reaches the network.
 */

export const DEFAULT_PASSWORD = 'correct-horse-battery';
export const TOKEN_LIFETIME_SECONDS = 3600;

export const DUPLICATE_EMAIL_DETAIL = 'An account with this email address already exists.';
export const INVALID_CREDENTIALS_DETAIL = 'Incorrect email address or password.';
export const INVALID_TOKEN_DETAIL = 'Your session is invalid or has expired. Please log in again.';
const AUTHENTICATION_REQUIRED_DETAIL = 'Authentication is required. Please log in.';
const SERVICE_UNAVAILABLE_DETAIL = 'The service is temporarily unavailable. Please try again shortly.';

export interface FakeAccount {
  id: number;
  email: string;
  password: string;
  role: Role;
  createdAt: string;
}

export interface RecordedRequest {
  method: string;
  path: string;
  body: unknown;
  authorization: string | null;
}

/** Produces the response for a request; may throw to simulate a network error. */
export type RouteHandler = (request: RecordedRequest) => Response | Promise<Response>;

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** A 422 response in the backend's sanitized format. */
export function validationErrorResponse(field: string, message: string): Response {
  return jsonResponse(422, {
    detail: [{ loc: ['body', field], msg: message, type: 'value_error' }],
  });
}

function stringField(body: unknown, key: string): string | undefined {
  if (!isJsonObject(body)) {
    return undefined;
  }
  const value = body[key];
  return typeof value === 'string' ? value : undefined;
}

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return input;
  }
  return input instanceof URL ? input.href : input.url;
}

export class FakeBackend {
  readonly requests: RecordedRequest[] = [];
  private readonly accounts: FakeAccount[] = [];
  private readonly tokens = new Map<string, number>();
  private readonly overrides = new Map<string, RouteHandler>();
  private nextTokenNumber = 1;
  private databaseAvailable = true;

  addAccount({
    email,
    password = DEFAULT_PASSWORD,
    role,
  }: {
    email: string;
    password?: string;
    role: Role;
  }): FakeAccount {
    const account: FakeAccount = {
      id: this.accounts.length + 1,
      email,
      password,
      role,
      createdAt: '2026-12-24T10:00:00Z',
    };
    this.accounts.push(account);
    return account;
  }

  /** A valid access token for `account`, as a successful login returns. */
  issueToken(account: FakeAccount): string {
    const token = `token-${String(this.nextTokenNumber++)}`;
    this.tokens.set(token, account.id);
    return token;
  }

  /** Makes every issued token invalid, as if they had expired. */
  invalidateTokens(): void {
    this.tokens.clear();
  }

  /** Simulates a database outage (health 503, account endpoints 503) or its end. */
  setDatabaseAvailable(available: boolean): void {
    this.databaseAvailable = available;
  }

  /** Replaces the response of one route, e.g. `respondWith('POST /api/auth/login', ...)`. */
  respondWith(route: string, handler: RouteHandler): void {
    this.overrides.set(route, handler);
  }

  requestsTo(route: string): RecordedRequest[] {
    return this.requests.filter(({ method, path }) => `${method} ${path}` === route);
  }

  /** Requests to the account endpoints (`/api/auth/...`). */
  accountRequests(): RecordedRequest[] {
    return this.requests.filter(({ path }) => path.startsWith('/api/auth/'));
  }

  readonly fetch = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    await Promise.resolve(); // Respond asynchronously, like a real server.
    const request: RecordedRequest = {
      method: init.method ?? 'GET',
      path: new URL(urlOf(input), 'http://localhost').pathname,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      authorization: new Headers(init.headers).get('Authorization'),
    };
    this.requests.push(request);

    const route = `${request.method} ${request.path}`;
    const override = this.overrides.get(route);
    if (override) {
      return override(request);
    }
    if (route === 'GET /api/health') {
      return this.health();
    }
    if (!this.databaseAvailable) {
      return jsonResponse(503, { detail: SERVICE_UNAVAILABLE_DETAIL });
    }
    switch (route) {
      case 'POST /api/auth/register':
        return this.register(request);
      case 'POST /api/auth/login':
        return this.login(request);
      case 'GET /api/auth/me':
        return this.currentUser(request);
      default:
        return jsonResponse(404, { detail: 'Not Found' });
    }
  };

  private health(): Response {
    return this.databaseAvailable
      ? jsonResponse(200, { status: 'ok', database: 'ok' })
      : jsonResponse(503, { status: 'unavailable', database: 'unavailable' });
  }

  private findByEmail(email: string): FakeAccount | undefined {
    const normalized = email.trim().toLowerCase();
    return this.accounts.find((account) => account.email.toLowerCase() === normalized);
  }

  private register({ body }: RecordedRequest): Response {
    const email = stringField(body, 'email')?.trim();
    const password = stringField(body, 'password');
    const role = ROLES.find((candidate) => candidate === stringField(body, 'role'));
    if (!email || !password || !role) {
      return validationErrorResponse('email', 'Field required');
    }
    if (this.findByEmail(email)) {
      return jsonResponse(409, { detail: DUPLICATE_EMAIL_DETAIL });
    }
    return jsonResponse(201, this.userJson(this.addAccount({ email, password, role })));
  }

  private login({ body }: RecordedRequest): Response {
    const account = this.findByEmail(stringField(body, 'email') ?? '');
    if (!account || account.password !== stringField(body, 'password')) {
      return jsonResponse(401, { detail: INVALID_CREDENTIALS_DETAIL });
    }
    return jsonResponse(200, {
      access_token: this.issueToken(account),
      token_type: 'bearer',
      expires_in: TOKEN_LIFETIME_SECONDS,
    });
  }

  private currentUser({ authorization }: RecordedRequest): Response {
    if (!authorization?.startsWith('Bearer ')) {
      return jsonResponse(401, { detail: AUTHENTICATION_REQUIRED_DETAIL });
    }
    const userId = this.tokens.get(authorization.slice('Bearer '.length));
    const account = this.accounts.find(({ id }) => id === userId);
    if (!account) {
      return jsonResponse(401, { detail: INVALID_TOKEN_DETAIL });
    }
    return jsonResponse(200, this.userJson(account));
  }

  private userJson(account: FakeAccount) {
    return {
      id: account.id,
      email: account.email,
      role: account.role,
      created_at: account.createdAt,
    };
  }
}

/** Replaces the global `fetch` with a new fake backend (restored after each test). */
export function installFakeBackend(): FakeBackend {
  const backend = new FakeBackend();
  vi.stubGlobal('fetch', vi.fn(backend.fetch));
  return backend;
}

/** Stores a session for `account`, as a login in an earlier visit would have. */
export function storeSessionFor(
  backend: FakeBackend,
  account: FakeAccount,
  expiresInMs = TOKEN_LIFETIME_SECONDS * 1000,
): string {
  const accessToken = backend.issueToken(account);
  window.localStorage.setItem(
    SESSION_STORAGE_KEY,
    JSON.stringify({ accessToken, expiresAt: Date.now() + expiresInMs }),
  );
  return accessToken;
}
