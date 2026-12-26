import { useEffect, useRef } from 'react';
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { MyApplications, JobApplicants } from './applications/ApplicationLists';
import type { Role } from './accounts/api';
import { AccountForm } from './accounts/AccountForm';
import { AccountPage } from './accounts/AccountPage';
import { useSession } from './accounts/useSession';
import { ConnectionStatus } from './ConnectionStatus';
import { BrowseJobs } from './jobs/BrowseJobs';
import { EmployerJobs } from './jobs/EmployerJobs';
import { JobDetails } from './jobs/JobDetails';
import { EditJob, JobForm } from './jobs/JobForm';

const titles: Record<string, string> = {
  '/me/applications': 'My applications',
  '/jobs': 'Find a job', '/employer/jobs': 'My job postings', '/employer/jobs/new': 'Create a job',
  '/': 'Connection status', '/register': 'Create an account', '/login': 'Log in', '/account': 'My account',
};

export function App() {
  const auth = useSession();
  const { pathname, state } = useLocation();
  const jobReturn = typeof state?.returnToJob === 'number' && Number.isSafeInteger(state.returnToJob) && state.returnToJob > 0
    ? { returnToJob: state.returnToJob, listSearch: typeof state.listSearch === 'string' ? state.listSearch : undefined }
    : undefined;
  const navigate = useNavigate();
  const main = useRef<HTMLElement>(null);
  const previousPath = useRef(pathname);
  useEffect(() => {
    const detailTitle = /^\/jobs\/[^/]+$/.test(pathname) ? 'Job details' :
      /^\/employer\/jobs\/[^/]+\/edit$/.test(pathname) ? 'Edit job' : 'Page not found';
    const title = /^\/employer\/jobs\/[^/]+\/applicants$/.test(pathname) ? 'Applicants' : titles[pathname] ?? detailTitle;
    document.title = title + ' · JobBoard';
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
          {auth.user?.role === 'Candidate' && <NavLink to="/me/applications">My applications</NavLink>}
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
          <Route path="/jobs/:id" element={<JobDetails guest={!auth.session} candidateAccess={
            auth.user?.role === 'Candidate' && auth.session ? { token: auth.session.token, logout: auth.logout } : undefined
          } />} />
          <Route path="/employer/jobs" element={<RoleAccess auth={auth} role="Employer" />}>
            <Route index element={<EmployerJobs />} />
            <Route path="new" element={<JobForm />} />
            <Route path=":id/applicants" element={<JobApplicants />} />
            <Route path=":id/edit" element={<EditJob />} />
          </Route>
          <Route element={<RoleAccess auth={auth} role="Candidate" />}>
            <Route path="/me/applications" element={<MyApplications />} />
          </Route>
          <Route path="/register" element={auth.session ? <Navigate to="/account" replace /> :
            <AccountForm key="register" mode="register" jobReturn={jobReturn} onLogin={auth.start} />} />
          <Route path="/login" element={auth.session ?
            <Navigate to={jobReturn ? '/jobs/' + jobReturn.returnToJob : '/account'} state={jobReturn && { listSearch: jobReturn.listSearch }} replace /> :
            <AccountForm key="login" mode="login" jobReturn={jobReturn} onLogin={auth.start} registeredEmail={state?.registeredEmail} />} />
          <Route path="/account" element={auth.session ?
            <AccountPage user={auth.user} failed={auth.failed} retry={auth.retry} logout={logout} /> :
            <Navigate to="/login" replace />} />
          <Route path="*" element={<section className="account-page"><h1>Page not found</h1><Link to="/">Return to JobBoard</Link></section>} />
        </Routes>
      </main>
    </>
  );
}

function RoleAccess({ auth, role }: { auth: ReturnType<typeof useSession>; role: Role }) {
  if (!auth.session) return <Navigate to="/login" replace />;
  if (auth.failed) return <section className="account-page"><h1>{role === 'Employer' ? 'My job postings' : 'My applications'}</h1>
    <p role="alert">Your account could not be loaded.</p><button onClick={auth.retry}>Try again</button></section>;
  if (!auth.user) return <p role="status">Checking your account…</p>;
  if (auth.user.role !== role) return <section className="account-page"><h1>{role} access required</h1>
    <Link to="/jobs">Browse jobs</Link></section>;
  return <Outlet context={{ token: auth.session.token, logout: auth.logout }} />;
}
