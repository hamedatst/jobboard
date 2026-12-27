import { useNavigationState } from './shared/useNavigationState';
import { SiteLayout } from './shared/SiteLayout';
import { LoadState } from './shared/LoadState';
import { Link, Navigate, Outlet, Route, Routes, useNavigate } from 'react-router-dom';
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

export function App() {
  const auth = useSession();
  const state = useNavigationState();
  const jobReturn = state.returnToJob ? { returnToJob: state.returnToJob, listSearch: state.listSearch } : undefined;
  const navigate = useNavigate();
  function logout() {
    auth.logout();
    navigate('/login', { replace: true });
  }

  return (
    <SiteLayout role={auth.user?.role} signedIn={Boolean(auth.session)}>
      <Routes>
        <Route path="/" element={
          <div className="jobs-page">
            <div className="search-masthead home-masthead">
              <div><h1>Find a job</h1><Link className="button-link" to="/jobs">Browse jobs</Link></div>
            </div>
            <ConnectionStatus />
          </div>
        } />
        <Route path="/jobs" element={<BrowseJobs />} />
        <Route path="/jobs/:id" element={
          <JobDetails guest={!auth.session} candidateAccess={
            auth.user?.role === 'Candidate' && auth.session ? { token: auth.session.token, logout: auth.logout } : undefined
          }>
            {auth.session && !auth.user &&
              <LoadState loading="Checking your account…" error={auth.failed ? 'Your account could not be loaded.' : undefined} retry={auth.retry} />}
          </JobDetails>
        } />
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
          <AccountForm key="login" mode="login" jobReturn={jobReturn} onLogin={auth.start} registeredEmail={state.registeredEmail} />} />
        <Route path="/account" element={auth.session ?
          <AccountPage user={auth.user} failed={auth.failed} retry={auth.retry} logout={logout} /> :
          <Navigate to="/login" replace />} />
        <Route path="*" element={<section className="account-page"><h1>Page not found</h1><Link to="/">Return to JobBoard</Link></section>} />
      </Routes>
    </SiteLayout>
  );
}

function RoleAccess({ auth, role }: { auth: ReturnType<typeof useSession>; role: Role }) {
  if (!auth.session) return <Navigate to="/login" replace />;
  if (!auth.user) return <section className="account-page"><h1>{role === 'Employer' ? 'My job postings' : 'My applications'}</h1>
    <LoadState loading="Checking your account…" error={auth.failed ? 'Your account could not be loaded.' : undefined} retry={auth.retry} />
  </section>;
  if (auth.user.role !== role) return <section className="account-page"><h1>{role} access required</h1>
    <Link to="/jobs">Browse jobs</Link></section>;
  return <Outlet context={{ token: auth.session.token, logout: auth.logout }} />;
}
