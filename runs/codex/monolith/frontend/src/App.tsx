import { useEffect, useRef, useState } from "react";
import AccountForm from "./accounts/AccountForm";
import { pageFor } from "./accounts/session";
import { useAccount } from "./accounts/useAccount";
import { Activity, LockKeyhole } from "lucide-react";
import AccountSummary from "./accounts/AccountSummary";
import SiteHeader from "./SiteHeader";
import { Applicants, MyApplications } from "./applications/ApplicationLists";
import ConnectionStatus from "./ConnectionStatus";
import illustration from "./briefcase.svg";
import EmployerJobs from "./jobs/EmployerJobs";
import { accountLinks, pageNumber } from "./jobs/model";
import JobDetail from "./jobs/JobDetail";
import PublicJobs from "./jobs/PublicJobs";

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
  const previous = useRef({ hash, page });

  useEffect(() => {
    const navigate = () => setHash(window.location.hash);
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);

  useEffect(() => {
    document.title = titles[page] + " · JobBoard";
    if (previous.current.hash === hash && previous.current.page === page) return;
    previous.current = { hash, page };
    main.current?.focus({ preventScroll: true });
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
          jobsPage={pageNumber(params, "jobs_page")}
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
        <section className="empty">
          <LockKeyhole className="access-icon" aria-hidden="true" size={40} />
          <h1>{candidateOnly ? "Candidate access required" : "Employer access required"}</h1>
          <p>
            {candidateOnly
              ? "Only candidates can track their applications."
              : "Only employers can manage job postings and review applicants."}
          </p>
          <a href="#/jobs">Browse jobs</a>
        </section>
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
            <AccountSummary state={state} retry={() => loggedIn(state.session)} logout={logout} />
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
      <SiteHeader state={state} page={page} links={links} skip={() => main.current?.focus()} />
      <main
        className={
          accountLayout ? "account-layout" : page === "jobs" ? "browse" : "container jobs-layout"
        }
        ref={main}
        tabIndex={-1}
      >
        {content()}
      </main>
      <footer className="container">
        <span>JobBoard</span>
        <a className="connection-link" href="#/status">
          <Activity size={17} aria-hidden="true" />
          Connection status
        </a>
      </footer>
    </>
  );
}
