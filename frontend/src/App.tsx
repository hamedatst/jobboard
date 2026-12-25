import { useEffect, useRef } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AccountForm } from './accounts/AccountForm';
import { AccountPage } from './accounts/AccountPage';
import { useSession } from './accounts/useSession';
import { ConnectionStatus } from './ConnectionStatus';

const titles: Record<string, string> = {
  '/': 'Connection status', '/register': 'Create an account', '/login': 'Log in', '/account': 'My account',
};

export function App() {
  const auth = useSession();
  const { pathname, state } = useLocation();
  const navigate = useNavigate();
  const main = useRef<HTMLElement>(null);
  const previousPath = useRef(pathname);
  useEffect(() => {
    document.title = (titles[pathname] ?? 'Page not found') + ' · JobBoard';
    if (previousPath.current !== pathname) main.current?.focus();
    previousPath.current = pathname;
  }, [pathname]);

  function logout() {
    auth.logout();
    navigate('/login', { replace: true });
  }

  return (
    <>
      <header className="site-header">
        <Link className="wordmark" to="/">JobBoard</Link>
        <nav aria-label="Main navigation">
          <NavLink to="/">Connection status</NavLink>
          {auth.session ? <NavLink to="/account">My account</NavLink> : <>
            <NavLink to="/login">Log in</NavLink>
            <NavLink className="nav-action" to="/register">Register</NavLink>
          </>}
        </nav>
      </header>
      <main ref={main} tabIndex={-1}>
        <Routes>
          <Route path="/" element={<ConnectionStatus />} />
          <Route path="/register" element={auth.session ? <Navigate to="/account" replace /> :
            <AccountForm key="register" mode="register" onLogin={auth.start} />} />
          <Route path="/login" element={auth.session ? <Navigate to="/account" replace /> :
            <AccountForm key="login" mode="login" onLogin={auth.start} registeredEmail={state?.registeredEmail} />} />
          <Route path="/account" element={auth.session ?
            <AccountPage user={auth.user} failed={auth.failed} retry={auth.retry} logout={logout} /> :
            <Navigate to="/login" replace />} />
          <Route path="*" element={<section className="account-page"><h1>Page not found</h1><Link to="/">Return to JobBoard</Link></section>} />
        </Routes>
      </main>
    </>
  );
}
