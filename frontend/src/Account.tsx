import { useEffect, type ReactNode } from "react";
import { logout, readSession, type Role, type User } from "./auth";
import { useResource } from "./useResource";

export function SignedIn({ role, children }: {
  role?: Role;
  children: (user: User) => ReactNode;
}) {
  const { data: user, error } = useResource<User>("auth/me", true);
  useEffect(() => {
    const session = readSession();
    if (!session) return;
    const expiry = window.setTimeout(logout, Date.parse(session.expires_at) - Date.now());
    return () => window.clearTimeout(expiry);
  }, []);

  if (error) return <main><p role="alert">{error} <a href={location.href}>Try again</a></p><button onClick={logout}>Log out</button></main>;
  if (!user) return <main><p role="status">Loading account…</p></main>;
  if (role && user.role !== role) {
    return <main><h1>{role} access required</h1><a href="/jobs">Browse jobs</a></main>;
  }
  return children(user);
}

export function Account() {
  return <SignedIn>{user => <main>
    <h1>My account</h1>
    <section>
      <dl>
        <dt>Email address</dt><dd>{user.email}</dd>
        <dt>Account role</dt><dd>{user.role}</dd>
      </dl>
      <div className="controls">
        <a href={user.role === "Employer" ? "/employer/jobs" : "/jobs"}>
          {user.role === "Employer" ? "Manage jobs" : "Browse jobs"}
        </a>
        {user.role === "Candidate" && <a href="/me/applications">My applications</a>}
        <button onClick={logout}>Log out</button>
      </div>
    </section>
  </main>}</SignedIn>;
}
