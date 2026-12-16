import type { Session, User } from "./api";

export type AuthState =
  | { kind: "guest"; message?: string; email?: string }
  | { kind: "checking" | "offline"; session: Session }
  | { kind: "signedIn"; session: Session; user: User };

const key = "jobboard.session";

export function signOut(message?: string): AuthState {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Storage may be unavailable in private browsing.
  }
  return { kind: "guest", message: typeof message === "string" ? message : "You’ve logged out." };
}

export function beginSession(session: Session): AuthState {
  try {
    sessionStorage.setItem(key, JSON.stringify(session));
  } catch {
    // The in-memory session remains usable until reload.
  }
  return { kind: "checking", session };
}

export function restoreSession(): AuthState {
  try {
    const saved = sessionStorage.getItem(key);
    if (!saved) return { kind: "guest" };
    const data: unknown = JSON.parse(saved);
    if (typeof data === "object" && data &&
        "token" in data && typeof data.token === "string" && data.token &&
        "expiresAt" in data && typeof data.expiresAt === "number" && data.expiresAt > Date.now()) {
      return { kind: "checking", session: { token: data.token, expiresAt: data.expiresAt } };
    }
  } catch {
    // Ignore inaccessible or corrupt storage. Never trust a cached identity.
  }
  return signOut("Please log in again.");
}

export function pageFor(hash: string, state: AuthState) {
  if (!hash || hash === "#/jobs") return "jobs";
  if (/^#\/jobs\/[0-9]+$/.test(hash)) return "detail";
  if (hash === "#/status") return "status";
  if (hash === "#/me/applications" && state.kind === "signedIn") {
    return state.user.role === "Candidate" ? "applications" : "forbidden";
  }
  if (/^#\/employer\/jobs\/[0-9]+\/applications$/.test(hash) && state.kind === "signedIn") {
    return state.user.role === "Employer" ? "applicants" : "forbidden";
  }
  if (hash === "#/employer/jobs" && state.kind === "signedIn") {
    return state.user.role === "Employer" ? "employer" : "forbidden";
  }
  if (state.kind !== "guest") return "account";
  return hash === "#/register" ? "register" : "login";
}
