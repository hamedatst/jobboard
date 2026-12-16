export type Role = "Candidate" | "Employer";
export type User = { id: number; email: string; role: Role; created_at: string };
export type Session = { access_token: string; expires_at: string };

const sessionKey = "jobboard.session";

export function saveSession(session: Session) {
  sessionStorage.setItem(sessionKey, JSON.stringify({
    access_token: session.access_token,
    expires_at: session.expires_at,
  }));
}

export function clearSession() {
  sessionStorage.removeItem(sessionKey);
}

export function readSession(): Session | null {
  const saved = sessionStorage.getItem(sessionKey);
  if (!saved) return null;
  try {
    const session = JSON.parse(saved);
    if (typeof session?.access_token === "string" && Date.parse(session.expires_at) > Date.now()) {
      return session;
    }
  } catch {
    // Discard unreadable storage just like an expired session.
  }
  clearSession();
  return null;
}

export class RequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api/${path}`, { ...options, cache: "no-store" });
  if (!response.ok) {
    const { detail } = await response.json().catch(() => ({}));
    let message = "The request failed. Please try again.";
    if (typeof detail === "string") message = detail;
    if (Array.isArray(detail)) {
      message = detail.map(error => `${error.loc.at(-1)}: ${error.msg}`).join(". ");
    }
    throw new RequestError(response.status, message);
  }
  return response.json();
}

export function logout() {
  clearSession();
  window.location.replace("/login");
}

export async function protectedRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const session = readSession();
  if (!session) {
    logout();
    throw new RequestError(401, "Please log in.");
  }
  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${session.access_token}`);
  try {
    return await apiRequest<T>(path, { ...options, headers });
  } catch (reason) {
    if (reason instanceof RequestError && reason.status === 401) logout();
    throw reason;
  }
}
