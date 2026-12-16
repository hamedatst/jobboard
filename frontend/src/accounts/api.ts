export type Role = 'Candidate' | 'Employer'
export type User = { id: string; email: string; role: Role }
type LoginDetails = { email: string; password: string }
type Registration = LoginDetails & { role: Role }

export class AccountError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message)
  }
}

async function request(path: string, init: RequestInit, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(`/api/auth/${path}`, {
    ...init,
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
  })
  if (!response.ok) {
    const messages: Record<number, string> = {
      401: 'The email or password is incorrect.',
      409: 'This email is already registered. Log in to your account.',
      422: 'Check the email, password and account details and try again.',
    }
    throw new AccountError(response.status, messages[response.status] ?? 'Account services are unavailable. Try again.')
  }
  return response.json()
}

function readUser(body: unknown): User {
  if (
    typeof body === 'object' && body !== null &&
    'id' in body && typeof body.id === 'string' &&
    'email' in body && typeof body.email === 'string' &&
    'role' in body && (body.role === 'Candidate' || body.role === 'Employer')
  ) {
    return { id: body.id, email: body.email, role: body.role }
  }
  throw new Error('Invalid user response')
}

function post(details: LoginDetails): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(details) }
}

export async function register(details: Registration, signal: AbortSignal): Promise<User> {
  return readUser(await request('register', post(details), signal))
}

export async function login(details: LoginDetails, signal: AbortSignal): Promise<string> {
  const body = await request('login', post(details), signal)
  if (typeof body === 'object' && body !== null && 'access_token' in body && typeof body.access_token === 'string' && body.access_token) {
    return body.access_token
  }
  throw new Error('Invalid token response')
}

export async function currentUser(token: string, signal: AbortSignal): Promise<User> {
  return readUser(await request('me', { headers: { Authorization: `Bearer ${token}` } }, signal))
}
