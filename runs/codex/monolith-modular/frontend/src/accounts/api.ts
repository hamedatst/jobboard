export type Role = 'Candidate' | 'Employer';
export interface User {
  id: number;
  email: string;
  role: Role;
}

export class AccountError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

async function request(path: string, init: RequestInit, signal: AbortSignal): Promise<unknown> {
  const response = await fetch('/api/auth/' + path, {
    ...init,
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
  });
  if (!response.ok) {
    const messages: Record<number, string> = {
      401: 'The email or password is incorrect.',
      409: 'This email is already registered. Log in to continue.',
      422: 'Check the email, password and account type and try again.',
    };
    throw new AccountError(response.status, messages[response.status] ?? 'The service is unavailable. Try again.');
  }
  return response.json();
}

function post(body: object): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

export async function register(email: string, password: string, role: Role, signal: AbortSignal) {
  await request('register', post({ email, password, role }), signal);
}

export async function login(email: string, password: string, signal: AbortSignal) {
  const data = await request('login', post({ email, password }), signal);
  if (!data || typeof data !== 'object' || !('access_token' in data) ||
      typeof data.access_token !== 'string' || !data.access_token ||
      !('expires_in' in data) || typeof data.expires_in !== 'number' || data.expires_in <= 0) {
    throw new Error('Invalid login response');
  }
  return { token: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
}

export async function currentUser(token: string, signal: AbortSignal): Promise<User> {
  const data = await request('me', { headers: { Authorization: 'Bearer ' + token } }, signal);
  if (!data || typeof data !== 'object' || !('id' in data) || typeof data.id !== 'number' ||
      !('email' in data) || typeof data.email !== 'string' || !('role' in data) ||
      (data.role !== 'Candidate' && data.role !== 'Employer')) {
    throw new Error('Invalid account response');
  }
  return { id: data.id, email: data.email, role: data.role };
}
