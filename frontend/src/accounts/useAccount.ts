import { useCallback, useEffect, useState } from "react";
import { AccountError, currentUser, type Session } from "./api";
import { beginSession, restoreSession, signOut, type AuthState } from "./session";

export function useAccount() {
  const [state, setState] = useState<AuthState>(restoreSession);
  const session = state.kind === "guest" ? null : state.session;

  const logout = useCallback((message?: string) => {
    setState(signOut(message));
    window.location.hash = "/login";
  }, []);

  useEffect(() => {
    if (!session) return;
    const timeout = window.setTimeout(
      () => logout("Your session expired. Please log in again."),
      Math.max(0, session.expiresAt - Date.now()),
    );
    return () => window.clearTimeout(timeout);
  }, [session, logout]);

  useEffect(() => {
    if (state.kind !== "checking") return;
    const controller = new AbortController();
    const { session } = state;
    currentUser(session.token, controller.signal).then(
      (user) => {
        if (!controller.signal.aborted) {
          setState((active) => active === state ? { kind: "signedIn", session, user } : active);
        }
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof AccountError && error.status === 401) {
          logout("Your session ended. Please log in again.");
        } else {
          setState((active) => active === state ? { kind: "offline", session } : active);
        }
      },
    );
    return () => controller.abort();
  }, [state, logout]);

  function registered(email: string, loginHref: string) {
    setState({ kind: "guest", email, message: "Account created. Log in to continue." });
    window.location.hash = loginHref;
  }

  function loggedIn(session: Session, destination = "/account") {
    setState(beginSession(session));
    window.location.hash = destination;
  }

  return { state, registered, loggedIn, logout };
}
