import { useEffect, useState } from "react";
import { authRequest, clearSession, readSession, RequestError, type User } from "./auth";

export function Account() {
  const [user, setUser] = useState<User | null>(null);
  const [failed, setFailed] = useState(false);

  function logout() {
    clearSession();
    setUser(null);
    window.location.replace("/login");
  }

  useEffect(() => {
    const session = readSession();
    if (!session) {
      window.location.replace("/login");
      return;
    }
    const controller = new AbortController();
    const expiry = window.setTimeout(logout, Date.parse(session.expires_at) - Date.now());
    authRequest<User>("me", {
      headers: { Authorization: `Bearer ${session.access_token}` },
      signal: controller.signal,
    }).then(setUser).catch(reason => {
      if (controller.signal.aborted) return;
      if (reason instanceof RequestError && reason.status === 401) logout();
      else setFailed(true);
    });
    return () => {
      controller.abort();
      window.clearTimeout(expiry);
    };
  }, []);

  return (
    <main>
      <h1>My account</h1>
      <section>
        {user ? <dl>
          <dt>Email address</dt><dd>{user.email}</dd>
          <dt>Account role</dt><dd>{user.role}</dd>
        </dl> : failed
          ? <p role="alert">Could not load your account. <a href="/account">Try again</a></p>
          : <p role="status">Loading account…</p>}
        {(user || failed) && <button onClick={logout}>Log out</button>}
      </section>
    </main>
  );
}
