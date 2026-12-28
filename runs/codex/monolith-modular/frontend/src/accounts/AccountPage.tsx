import type { User } from './api';

interface Props {
  user: User | null;
  failed: boolean;
  retry: () => void;
  logout: () => void;
}

export function AccountPage({ user, failed, retry, logout }: Props) {
  return (
    <section className="account-page">
      <h1>My account</h1>
      <div className="panel">
        {user ? (
          <dl className="profile">
            <dt>Email address</dt><dd>{user.email}</dd>
            <dt>Account type</dt><dd>{user.role}</dd>
          </dl>
        ) : failed ? (
          <>
            <p role="alert">Your account could not be loaded.</p>
            <button type="button" onClick={retry}>Try again</button>
          </>
        ) : <p role="status">Loading your account…</p>}
        <div className="account-actions"><button type="button" onClick={logout}>Log out</button></div>
      </div>
    </section>
  );
}
