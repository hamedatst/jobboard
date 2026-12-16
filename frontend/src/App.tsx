import { useEffect, useRef } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { AccountForm } from './accounts/AccountForm'
import { AccountPage } from './accounts/AccountPage'
import { useSession } from './accounts/useSession'
import { StatusPage } from './StatusPage'

export function App() {
  const session = useSession()
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  useEffect(() => {
    document.title = `${main.current?.querySelector('h1')?.textContent ?? 'Account'} · JobBoard`
    main.current?.focus()
  }, [pathname])

  return (
    <>
      <header>
        <div className="container masthead">
          <Link className="brand" to="/">JobBoard</Link>
          <nav aria-label="Main navigation">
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
          <Route path="/register" element={session.signedIn ? <Navigate to="/account" replace /> :
            <AccountForm key="register" mode="register" startSession={session.start} />} />
          <Route path="/login" element={session.signedIn ? <Navigate to="/account" replace /> :
            <AccountForm key="login" mode="login" startSession={session.start} />} />
          <Route path="/account" element={<AccountPage session={session} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  )
}
