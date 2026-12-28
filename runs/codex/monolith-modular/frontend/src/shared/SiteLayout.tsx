import { type ReactNode, useEffect, useRef } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import type { Role } from '../accounts/api';

const titles: Record<string, string> = {
  '/me/applications': 'My applications',
  '/jobs': 'Find a job', '/employer/jobs': 'My job postings', '/employer/jobs/new': 'Create a job',
  '/': 'Connection status', '/register': 'Create an account', '/login': 'Log in', '/account': 'My account',
};

interface Props {
  role?: Role;
  signedIn: boolean;
  children: ReactNode;
}

export function SiteLayout({ role, signedIn, children }: Props) {
  const { pathname } = useLocation();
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

  return <>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <header className="site-header"><div className="header-inner">
      <Link className="wordmark" to="/jobs"><span className="brand-mark" aria-hidden="true" />JobBoard</Link>
      <nav aria-label="Main navigation">
        <NavLink to="/jobs">Find jobs</NavLink>
        {role === 'Employer' && <NavLink to="/employer/jobs">My postings</NavLink>}
        {role === 'Candidate' && <NavLink to="/me/applications">My applications</NavLink>}
        <NavLink to="/">Connection status</NavLink>
        {signedIn ? <NavLink to="/account">My account</NavLink> : <>
          <NavLink to="/login">Log in</NavLink>
          <NavLink className="nav-action" to="/register">Register</NavLink>
        </>}
      </nav>
    </div></header>
    <main id="main-content" ref={main} tabIndex={-1}>
      {children}
    </main>
  </>;
}
