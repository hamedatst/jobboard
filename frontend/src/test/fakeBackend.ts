import { vi } from 'vitest';

import { isJsonObject } from '../api/decode';
import { SESSION_STORAGE_KEY } from '../auth/sessionStore';
import {
  EMPLOYMENT_TYPES,
  JOB_STATUSES,
  WORK_MODES,
  type EmploymentType,
  type JobStatus,
  type WorkMode,
} from '../types/job';
import { ROLES, type Role } from '../types/user';

/**
 * In-memory stand-in for the backend (health, account and job endpoints), installed
 * as the global `fetch`. Responses mirror the real API contract (status codes
 * and bodies), so tests exercise the real API client. The test setup installs
 * a fresh instance before every test, so no test reaches the network.
 */

export const DEFAULT_PASSWORD = 'correct-horse-battery';
export const TOKEN_LIFETIME_SECONDS = 3600;

export const DUPLICATE_EMAIL_DETAIL = 'An account with this email address already exists.';
export const INVALID_CREDENTIALS_DETAIL = 'Incorrect email address or password.';
export const INVALID_TOKEN_DETAIL = 'Your session is invalid or has expired. Please log in again.';
export const JOB_NOT_FOUND_DETAIL = 'The job posting was not found.';
export const EMPLOYER_ONLY_DETAIL = 'Only employer accounts can manage job postings.';
export const NOT_JOB_OWNER_DETAIL = 'You can only manage your own job postings.';
const AUTHENTICATION_REQUIRED_DETAIL = 'Authentication is required. Please log in.';
const SERVICE_UNAVAILABLE_DETAIL = 'The service is temporarily unavailable. Please try again shortly.';

export interface FakeAccount {
  id: number;
  email: string;
  password: string;
  role: Role;
  createdAt: string;
}

export interface FakeJob {
  id: number;
  employerId: number;
  title: string;
  companyName: string;
  description: string;
  location: string;
  workMode: WorkMode;
  employmentType: EmploymentType;
  status: JobStatus;
  createdAt: string;
  updatedAt: string;
}

export interface RecordedRequest {
  method: string;
  path: string;
  query: URLSearchParams;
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
export function validationErrorResponse(
  field: string,
  message: string,
  location: 'body' | 'query' = 'body',
): Response {
  return jsonResponse(422, {
    detail: [{ loc: [location, field], msg: message, type: 'value_error' }],
  });
}

/** Text limits of the job fields, as enforced by the backend. */
const JOB_TEXT_FIELDS = [
  ['title', 3, 120],
  ['company_name', 2, 100],
  ['description', 30, 5000],
  ['location', 2, 100],
] as const;

const JOB_SAMPLE_DESCRIPTION =
  'Join our team to design, build and operate reliable services for our customers.';

/** Creation time of the n-th job added by a test: one hour apart, oldest first. */
function jobTimestamp(sequence: number): string {
  return new Date(Date.UTC(2026, 11, 1, 9 + sequence)).toISOString().replace('.000Z', 'Z');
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
  private readonly jobs: FakeJob[] = [];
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

  /** Adds a job of `employer`; each job is created one hour after the previous one. */
  addJob(employer: FakeAccount, overrides: Partial<Omit<FakeJob, 'id' | 'employerId'>> = {}): FakeJob {
    const createdAt = jobTimestamp(this.jobs.length);
    const job: FakeJob = {
      id: this.jobs.length + 1,
      employerId: employer.id,
      title: `Opening ${String(this.jobs.length + 1)}`,
      companyName: 'Acme Corporation',
      description: JOB_SAMPLE_DESCRIPTION,
      location: 'Berlin, Germany',
      workMode: 'Hybrid',
      employmentType: 'Full-time',
      status: 'Published',
      createdAt,
      updatedAt: createdAt,
      ...overrides,
    };
    this.jobs.push(job);
    return job;
  }

  /** The stored job with `id` (e.g. to check a change made through the interface). */
  job(id: number): FakeJob | undefined {
    return this.jobs.find((job) => job.id === id);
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
    const url = new URL(urlOf(input), 'http://localhost');
    const request: RecordedRequest = {
      method: init.method ?? 'GET',
      path: url.pathname,
      query: url.searchParams,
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
    const jobId = /^\/api\/jobs\/(\d+)$/.exec(request.path)?.[1];
    if (jobId !== undefined) {
      return this.jobRoute(request, Number(jobId));
    }
    switch (route) {
      case 'POST /api/auth/register':
        return this.register(request);
      case 'POST /api/auth/login':
        return this.login(request);
      case 'GET /api/auth/me':
        return this.currentUser(request);
      case 'GET /api/jobs':
        return this.searchJobs(request);
      case 'POST /api/jobs':
        return this.createJob(request);
      case 'GET /api/employer/jobs':
        return this.employerJobs(request);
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

  /** The account of the request's access token, or the 401 response. */
  private authenticate({ authorization }: RecordedRequest): FakeAccount | Response {
    if (!authorization?.startsWith('Bearer ')) {
      return jsonResponse(401, { detail: AUTHENTICATION_REQUIRED_DETAIL });
    }
    const userId = this.tokens.get(authorization.slice('Bearer '.length));
    const account = this.accounts.find(({ id }) => id === userId);
    return account ?? jsonResponse(401, { detail: INVALID_TOKEN_DETAIL });
  }

  /** The employer account of the request, or the 401/403 response. */
  private authenticateEmployer(request: RecordedRequest): FakeAccount | Response {
    const account = this.authenticate(request);
    if (account instanceof Response || account.role === 'Employer') {
      return account;
    }
    return jsonResponse(403, { detail: EMPLOYER_ONLY_DETAIL });
  }

  private currentUser(request: RecordedRequest): Response {
    const account = this.authenticate(request);
    return account instanceof Response ? account : jsonResponse(200, this.userJson(account));
  }

  // --- Jobs ------------------------------------------------------------------

  private jobRoute(request: RecordedRequest, id: number): Response {
    if (request.method === 'GET') {
      return this.readJob(request, id);
    }
    if (request.method === 'PATCH') {
      return this.updateJob(request, id);
    }
    return jsonResponse(405, { detail: 'Method Not Allowed' });
  }

  private searchJobs(request: RecordedRequest): Response {
    const { query } = request;
    const text = (name: string) => (query.get(name) ?? '').trim().toLowerCase();
    const q = text('q');
    const location = text('location');
    const workMode = query.get('work_mode') ?? '';
    const employmentType = query.get('employment_type') ?? '';
    if (workMode && !WORK_MODES.some((mode) => mode === workMode)) {
      return validationErrorResponse('work_mode', 'Input should be a valid work mode', 'query');
    }
    if (employmentType && !EMPLOYMENT_TYPES.some((type) => type === employmentType)) {
      return validationErrorResponse('employment_type', 'Input should be valid', 'query');
    }
    const matches = this.jobs.filter(
      (job) =>
        job.status === 'Published' &&
        (!q || job.title.toLowerCase().includes(q) || job.companyName.toLowerCase().includes(q)) &&
        (!location || job.location.toLowerCase().includes(location)) &&
        (!workMode || job.workMode === workMode) &&
        (!employmentType || job.employmentType === employmentType),
    );
    return this.jobPage(request, matches);
  }

  private employerJobs(request: RecordedRequest): Response {
    const employer = this.authenticateEmployer(request);
    if (employer instanceof Response) {
      return employer;
    }
    return this.jobPage(
      request,
      this.jobs.filter((job) => job.employerId === employer.id),
    );
  }

  /** Newest first, paginated as `page` and `page_size` request (422 if invalid). */
  private jobPage(request: RecordedRequest, jobs: FakeJob[]): Response {
    const page = Number(request.query.get('page') ?? '1');
    const pageSize = Number(request.query.get('page_size') ?? '10');
    if (!Number.isInteger(page) || page < 1) {
      return validationErrorResponse('page', 'Input should be greater than or equal to 1', 'query');
    }
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      return validationErrorResponse('page_size', 'Input should be between 1 and 100', 'query');
    }
    const sorted = [...jobs].sort(
      (a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id,
    );
    const start = (page - 1) * pageSize;
    return jsonResponse(200, {
      items: sorted.slice(start, start + pageSize).map((job) => this.jobJson(job)),
      page,
      page_size: pageSize,
      total: sorted.length,
    });
  }

  private readJob(request: RecordedRequest, id: number): Response {
    let viewer: FakeAccount | null = null;
    if (request.authorization !== null) {
      const account = this.authenticate(request);
      if (account instanceof Response) {
        return account;
      }
      viewer = account;
    }
    const job = this.job(id);
    if (!job || (job.status === 'Closed' && job.employerId !== viewer?.id)) {
      return jsonResponse(404, { detail: JOB_NOT_FOUND_DETAIL });
    }
    return jsonResponse(200, this.jobJson(job));
  }

  private createJob(request: RecordedRequest): Response {
    const employer = this.authenticateEmployer(request);
    if (employer instanceof Response) {
      return employer;
    }
    const invalid = this.invalidJobFields(request.body, true);
    if (invalid) {
      return invalid;
    }
    const field = (name: string) => stringField(request.body, name)?.trim() ?? '';
    const job = this.addJob(employer, {
      title: field('title'),
      companyName: field('company_name'),
      description: field('description'),
      location: field('location'),
      workMode: WORK_MODES.find((mode) => mode === field('work_mode')),
      employmentType: EMPLOYMENT_TYPES.find((type) => type === field('employment_type')),
      status: JOB_STATUSES.find((status) => status === field('status')) ?? 'Published',
    });
    return jsonResponse(201, this.jobJson(job));
  }

  private updateJob(request: RecordedRequest, id: number): Response {
    const employer = this.authenticateEmployer(request);
    if (employer instanceof Response) {
      return employer;
    }
    const job = this.job(id);
    if (!job) {
      return jsonResponse(404, { detail: JOB_NOT_FOUND_DETAIL });
    }
    if (job.employerId !== employer.id) {
      return jsonResponse(403, { detail: NOT_JOB_OWNER_DETAIL });
    }
    const invalid = this.invalidJobFields(request.body, false);
    if (invalid) {
      return invalid;
    }
    const body = isJsonObject(request.body) ? request.body : {};
    const text = (name: string) => stringField(body, name)?.trim();
    Object.assign(job, {
      title: text('title') ?? job.title,
      companyName: text('company_name') ?? job.companyName,
      description: text('description') ?? job.description,
      location: text('location') ?? job.location,
      workMode: WORK_MODES.find((mode) => mode === body.work_mode) ?? job.workMode,
      employmentType:
        EMPLOYMENT_TYPES.find((type) => type === body.employment_type) ?? job.employmentType,
      status: JOB_STATUSES.find((status) => status === body.status) ?? job.status,
      updatedAt: '2026-12-24T12:00:00Z',
    });
    return jsonResponse(200, this.jobJson(job));
  }

  /** The 422 response for the first invalid job field of `body`, if any. */
  private invalidJobFields(body: unknown, requireAll: boolean): Response | undefined {
    if (!isJsonObject(body) || (!requireAll && Object.keys(body).length === 0)) {
      return jsonResponse(422, {
        detail: [{ loc: ['body'], msg: 'Provide at least one field to update.', type: 'value_error' }],
      });
    }
    for (const [name, min, max] of JOB_TEXT_FIELDS) {
      const value = body[name];
      if (value === undefined && !requireAll) {
        continue;
      }
      const length = typeof value === 'string' ? Array.from(value.trim()).length : -1;
      if (length < min || length > max) {
        return validationErrorResponse(
          name,
          `String should have between ${String(min)} and ${String(max)} characters`,
        );
      }
    }
    const choices = [
      ['work_mode', WORK_MODES],
      ['employment_type', EMPLOYMENT_TYPES],
      ['status', JOB_STATUSES],
    ] as const;
    for (const [name, allowed] of choices) {
      const value = body[name];
      const optional = name === 'status' || !requireAll;
      if (value === undefined && optional) {
        continue;
      }
      if (!allowed.some((option) => option === value)) {
        return validationErrorResponse(name, 'Input should be one of the allowed values');
      }
    }
    return undefined;
  }

  private jobJson(job: FakeJob) {
    return {
      id: job.id,
      employer_id: job.employerId,
      title: job.title,
      company_name: job.companyName,
      description: job.description,
      location: job.location,
      work_mode: job.workMode,
      employment_type: job.employmentType,
      status: job.status,
      created_at: job.createdAt,
      updated_at: job.updatedAt,
    };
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
