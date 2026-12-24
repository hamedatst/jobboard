import { useEffect, useRef } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AccountForm } from './accounts/AccountForm'
import { AccountPage } from './accounts/AccountPage'
import { useSession } from './accounts/useSession'
import { SiteHeader } from './layout/SiteHeader'
import { HomePage } from './HomePage'
import { StatusPage } from './StatusPage'

import { BrowseJobs } from './jobs/BrowseJobs'
import { RoleArea } from './accounts/RoleArea'
import { CandidateDashboard, ApplicantsPage } from './applications/Dashboards'
import { EmployerJobs } from './jobs/EmployerJobs'
import { JobDetails } from './jobs/JobDetails'
import { JobEditor } from './jobs/JobEditor'

export function App() {
  const session = useSession()
  const { pathname, search, state } = useLocation()
  const afterLogin =
    typeof state?.jobId === 'string' ? (
      <Navigate
        to={`/jobs/${encodeURIComponent(state.jobId)}`}
        state={{ search: state.search }}
        replace
      />
    ) : (
      <Navigate to="/account" replace />
    )
  const main = useRef<HTMLElement>(null)
  const previousUrl = useRef(pathname + search)
  useEffect(() => {
    const url = pathname + search
    if (previousUrl.current !== url) main.current?.focus()
    previousUrl.current = url
  }, [pathname, search])
  useEffect(() => {
    const heading = main.current?.querySelector('h1')?.textContent
    document.title = heading ? `${heading} · JobBoard` : 'JobBoard'
  }, [pathname, session.lookup.status])

  return (
    <>
      <SiteHeader session={session} />
      <main id="main-content" className="container" tabIndex={-1} ref={main}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/status" element={<StatusPage />} />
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
          <Route
            path="/register"
            element={
              session.signedIn ? (
                afterLogin
              ) : (
                <AccountForm key="register" mode="register" startSession={session.start} />
              )
            }
          />
          <Route
            path="/login"
            element={
              session.signedIn ? (
                afterLogin
              ) : (
                <AccountForm key="login" mode="login" startSession={session.start} />
              )
            }
          />
          <Route path="/account" element={<AccountPage session={session} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  )
}
