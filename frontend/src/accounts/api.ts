export type Role = "Candidate" | "Employer";
export type User = { id: number; email: string; role: Role };
export type Session = { token: string; expiresAt: number };
type Credentials = { email: string; password: string };

export class AccountError extends Error {
  status: number;

  constructor(status: number) {
    const messages: Record<number, string> = {
      401: "The email or password is incorrect.",
      409: "This email is already registered. Log in with your existing account.",
      422: "Check your email address and account details and try again.",
      503: "JobBoard is temporarily unavailable. Try again in a moment.",
    };
    super(messages[status] ?? "Couldn’t connect to JobBoard. Please try again.");
    this.status = status;
  }
}

async function request(path: string, signal: AbortSignal, options: RequestInit): Promise<unknown> {
  try {
    const response = await fetch("/api/auth/" + path, {
      ...options,
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    });
    if (!response.ok) throw new AccountError(response.status);
    return await response.json();
  } catch (error) {
    if (error instanceof AccountError) throw error;
    throw new AccountError(0);
  }
}

function parseUser(data: unknown): User {
  if (typeof data !== "object" || !data ||
      !("id" in data) || typeof data.id !== "number" ||
      !("email" in data) || typeof data.email !== "string" ||
      !("role" in data) || (data.role !== "Candidate" && data.role !== "Employer")) {
    throw new AccountError(0);
  }
  return { id: data.id, email: data.email, role: data.role };
}

function post(body: Credentials): RequestInit {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

export async function register(body: Credentials & { role: Role }, signal: AbortSignal) {
  return parseUser(await request("register", signal, post(body)));
}

export async function login(body: Credentials, signal: AbortSignal): Promise<Session> {
  const started = Date.now();
  const data = await request("login", signal, post(body));
  if (typeof data !== "object" || !data ||
      !("access_token" in data) || typeof data.access_token !== "string" || !data.access_token ||
      !("expires_in" in data) || typeof data.expires_in !== "number" || data.expires_in <= 0) {
    throw new AccountError(0);
  }
  return { token: data.access_token, expiresAt: started + data.expires_in * 1000 };
}

export async function currentUser(token: string, signal: AbortSignal) {
  return parseUser(await request("me", signal, {
    headers: { Authorization: "Bearer " + token },
  }));
}
