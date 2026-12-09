import { useEffect, useRef, useState } from "react";
import AccountForm from "./accounts/AccountForm";
import { pageFor } from "./accounts/session";
import { useAccount } from "./accounts/useAccount";
import Brand from "./Brand";
import { Applicants, MyApplications } from "./applications/ApplicationLists";
import ConnectionStatus from "./ConnectionStatus";
import illustration from "./briefcase.svg";
import EmployerJobs from "./jobs/EmployerJobs";
import { accountLinks, pageNumber } from "./jobs/model";
import { JobDetail, PublicJobs } from "./jobs/PublicJobs";

const titles = {
  login: "Log in",
  register: "Create an account",
  account: "My account",
  status: "Connection status",
  jobs: "Find a job",
  detail: "Job details",
  employer: "My jobs",
  applications: "My applications",
  applicants: "Applicants",
  forbidden: "Access denied",
};

export default function App() {
  const [hash, setHash] = useState(window.location.hash);
  const [path, query] = hash.split("?");
  const params = new URLSearchParams(query);
  const { state, registered, loggedIn, logout } = useAccount();
  const page = pageFor(path, state);
  const links = accountLinks(params, page === "detail" ? path.slice("#/jobs/".length) : undefined);
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    const navigate = () => setHash(window.location.hash);
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);

  useEffect(() => {
    document.title = titles[page] + " · JobBoard";
    main.current?.focus();
    window.scrollTo(0, 0);
  }, [page, hash]);

  function content() {
    if (page === "jobs") return <PublicJobs key={hash} params={params} />;
    if (page === "detail")
      return (
        <JobDetail
          key={hash}
          id={Number(path.slice("#/jobs/".length))}
          params={params}
          loginHref={links.login}
          state={state}
          logout={logout}
        />
      );
    if (page === "applications" && state.kind === "signedIn")
      return (
        <MyApplications
          key={hash}
          token={state.session.token}
          page={pageNumber(params)}
          logout={logout}
        />
      );
    if (page === "applicants" && state.kind === "signedIn")
      return (
        <Applicants
          key={hash}
          jobId={Number(path.split("/")[3])}
          token={state.session.token}
          page={pageNumber(params)}
          logout={logout}
        />
      );
    if (page === "employer" && state.kind === "signedIn") {
      return (
        <EmployerJobs
          key={hash}
          token={state.session.token}
          page={pageNumber(params)}
          logout={logout}
        />
      );
    }
    if (page === "forbidden") {
      const candidateOnly = path === "#/me/applications";
      return (
        <>
          <h1>{candidateOnly ? "Candidate access required" : "Employer access required"}</h1>
          <p>
            {candidateOnly
              ? "Only candidates can track their applications."
              : "Only employers can manage job postings and review applicants."}
          </p>
          <a href="#/jobs">Browse jobs</a>
        </>
      );
    }
    return (
      <div className="connection">
        <section className="content">
          {page === "status" ? (
            <ConnectionStatus />
          ) : state.kind === "guest" ? (
            <AccountForm
              key={page}
              registering={page === "register"}
              email={state.email}
              message={state.message}
              switchHref={page === "register" ? links.login : links.register}
              onRegistered={(email) => registered(email, links.login)}
              onLogin={(session) => loggedIn(session, links.afterLogin)}
            />
          ) : (
            <>
              <h1>My account</h1>
              {state.kind === "signedIn" && (
                <>
                  <p role="status" className="intro">
                    You’re logged in to JobBoard.
                  </p>
                  <dl>
                    <dt>Email address</dt>
                    <dd>{state.user.email}</dd>
                    <dt>Account type</dt>
                    <dd>{state.user.role}</dd>
                  </dl>
                </>
              )}
              {state.kind === "checking" && <p role="status">Loading your account…</p>}
              {state.kind === "offline" && (
                <>
                  <p role="alert">
                    We couldn’t load your account. Check your connection and try again.
                  </p>
                  <button type="button" onClick={() => loggedIn(state.session)}>
                    Try again
                  </button>
                </>
              )}
              <button type="button" onClick={() => logout()}>
                Log out
              </button>
            </>
          )}
        </section>
        <div className="art">
          <img src={illustration} alt="" width="320" height="280" />
        </div>
      </div>
    );
  }

  const accountLayout = ["login", "register", "account", "status"].includes(page);
  return (
    <>
      <header className="site-header">
        <div className="site-bar">
          <a href="#/jobs" aria-label="JobBoard home">
            <Brand />
          </a>
          <nav aria-label="Main">
            <a href="#/jobs" aria-current={page === "jobs" ? "page" : undefined}>
              Find jobs
            </a>
            {state.kind === "signedIn" && state.user.role === "Candidate" && (
              <a
                href="#/me/applications"
                aria-current={page === "applications" ? "page" : undefined}
              >
                My applications
              </a>
            )}
            {state.kind === "signedIn" && state.user.role === "Employer" && (
              <a href="#/employer/jobs" aria-current={page === "employer" ? "page" : undefined}>
                My jobs
              </a>
            )}
            {state.kind === "guest" ? (
              <>
                <a href={links.login} aria-current={page === "login" ? "page" : undefined}>
                  Log in
                </a>
                <a className="join" href={links.register}>
                  Create account
                </a>
              </>
            ) : (
              <a href="#/account" aria-current={page === "account" ? "page" : undefined}>
                My account
              </a>
            )}
          </nav>
        </div>
      </header>
      <main className={accountLayout ? "account-layout" : "jobs-layout"} ref={main} tabIndex={-1}>
        {content()}
      </main>
      <footer>
        <a href="#/status">Connection status</a>
      </footer>
    </>
  );
}
