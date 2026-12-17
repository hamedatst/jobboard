import { useEffect, useRef } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { AccountForm } from './accounts/AccountForm'
import { AccountPage } from './accounts/AccountPage'
import { useSession } from './accounts/useSession'
import { StatusPage } from './StatusPage'

import { BrowseJobs } from './jobs/BrowseJobs'
import { RoleArea } from './accounts/RoleArea'
import { CandidateDashboard, ApplicantsPage } from './applications/Dashboards'
import { EmployerJobs } from './jobs/EmployerJobs'
import { JobDetails } from './jobs/JobDetails'
import { JobEditor } from './jobs/JobEditor'

export function App() {
  const session = useSession()
  const { pathname, state } = useLocation()
  const afterLogin = typeof state?.jobId === 'string'
    ? <Navigate to={`/jobs/${encodeURIComponent(state.jobId)}`} state={{ search: state.search }} replace />
    : <Navigate to="/account" replace />
  const main = useRef<HTMLElement>(null)
  useEffect(() => {
    main.current?.focus()
  }, [pathname])
  useEffect(() => {
    const heading = main.current?.querySelector('h1')?.textContent
    document.title = heading ? `${heading} · JobBoard` : 'JobBoard'
  }, [pathname, session.lookup.status])

  return (
    <>
      <header>
        <div className="container masthead">
          <Link className="brand" to="/">JobBoard</Link>
          <nav aria-label="Main navigation">
            <NavLink to="/jobs">Find a job</NavLink>
            {session.lookup.status === 'ready' && session.lookup.user.role === 'Employer' &&
              <NavLink to="/employer/jobs">My job postings</NavLink>}
            {session.lookup.status === 'ready' && session.lookup.user.role === 'Candidate' &&
              <NavLink to="/me/applications">My applications</NavLink>}
            <NavLink to="/">Service status</NavLink>
            {session.signedIn ? <NavLink to="/account">My account</NavLink> : <>
              <NavLink to="/login">Log in</NavLink>
              <NavLink to="/register">Register</NavLink>
            </>}
          </nav>
        </div>
      </header>
      <main className="container" tabIndex={-1} ref={main}>
        <Routes>
          <Route path="/" element={<StatusPage />} />
          <Route path="/jobs" element={<BrowseJobs />} />
          <Route path="/jobs/:id" element={<JobDetails session={session} />} />
          <Route path="/employer/jobs" element={<RoleArea session={session} role="Employer" />}>
            <Route index element={<EmployerJobs />} />
            <Route path="new" element={<JobEditor />} />
            <Route path=":id/applications" element={<ApplicantsPage />} />
            <Route path=":id/edit" element={<JobEditor />} />
          </Route>
          <Route path="/me/applications" element={<RoleArea session={session} role="Candidate" />}>
            <Route index element={<CandidateDashboard />} />
          </Route>
          <Route path="/register" element={session.signedIn ? afterLogin :
            <AccountForm key="register" mode="register" startSession={session.start} />} />
          <Route path="/login" element={session.signedIn ? afterLogin :
            <AccountForm key="login" mode="login" startSession={session.start} />} />
          <Route path="/account" element={<AccountPage session={session} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  )
}
