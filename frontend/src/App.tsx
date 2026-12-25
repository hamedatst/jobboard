import { useEffect, useRef } from 'react';
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AccountForm } from './accounts/AccountForm';
import { AccountPage } from './accounts/AccountPage';
import { useSession } from './accounts/useSession';
import { ConnectionStatus } from './ConnectionStatus';
import { BrowseJobs } from './jobs/BrowseJobs';
import { EmployerJobs } from './jobs/EmployerJobs';
import { JobDetails } from './jobs/JobDetails';
import { EditJob, JobForm } from './jobs/JobForm';

const titles: Record<string, string> = {
  '/jobs': 'Find a job', '/employer/jobs': 'My job postings', '/employer/jobs/new': 'Create a job',
  '/': 'Connection status', '/register': 'Create an account', '/login': 'Log in', '/account': 'My account',
};

export function App() {
  const auth = useSession();
  const { pathname, state } = useLocation();
  const navigate = useNavigate();
  const main = useRef<HTMLElement>(null);
  const previousPath = useRef(pathname);
  useEffect(() => {
    const detailTitle = /^\/jobs\/[^/]+$/.test(pathname) ? 'Job details' :
      /^\/employer\/jobs\/[^/]+\/edit$/.test(pathname) ? 'Edit job' : 'Page not found';
    document.title = (titles[pathname] ?? detailTitle) + ' · JobBoard';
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
        <Link className="wordmark" to="/jobs">JobBoard</Link>
        <nav aria-label="Main navigation">
          <NavLink to="/jobs">Find jobs</NavLink>
          {auth.user?.role === 'Employer' && <NavLink to="/employer/jobs">My postings</NavLink>}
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
          <Route path="/jobs" element={<BrowseJobs />} />
          <Route path="/jobs/:id" element={<JobDetails />} />
          <Route path="/employer/jobs" element={<EmployerAccess auth={auth} />}>
            <Route index element={<EmployerJobs />} />
            <Route path="new" element={<JobForm />} />
            <Route path=":id/edit" element={<EditJob />} />
          </Route>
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

function EmployerAccess({ auth }: { auth: ReturnType<typeof useSession> }) {
  if (!auth.session) return <Navigate to="/login" replace />;
  if (auth.failed) return <section className="account-page"><h1>My job postings</h1>
    <p role="alert">Your account could not be loaded.</p><button onClick={auth.retry}>Try again</button></section>;
  if (!auth.user) return <p role="status">Checking your account…</p>;
  if (auth.user.role !== 'Employer') return <section className="account-page"><h1>Employer access required</h1>
    <Link to="/jobs">Browse jobs</Link></section>;
  return <Outlet context={{ token: auth.session.token, logout: auth.logout }} />;
}
