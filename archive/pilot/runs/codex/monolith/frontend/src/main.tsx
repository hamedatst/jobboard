import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Account, SignedIn } from "./Account";
import { AccountForm } from "./AccountForm";
import { JobApplicants, MyApplications } from "./Applications";
import { JobDetails } from "./JobDetails";
import { EditJob, JobForm } from "./JobForm";
import { JobList } from "./JobList";
import { readSession } from "./auth";
import "./style.css";

type Status = "Checking" | "Operational" | "Unavailable";

function ServiceStatus() {
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<Status>("Checking");

  useEffect(() => {
    const controller = new AbortController();
    async function check() {
      try {
        const response = await fetch("/api/health", {
          signal: controller.signal,
          cache: "no-store",
        });
        const ready = response.ok && (await response.json()).status === "ok";
        setStatus(ready ? "Operational" : "Unavailable");
      } catch {
        if (!controller.signal.aborted) setStatus("Unavailable");
      }
    }
    void check();
    return () => controller.abort();
  }, [attempt]);

  function checkAgain() {
    setStatus("Checking");
    setAttempt((previous) => previous + 1);
  }

  return (
    <main>
      <h1>Service status</h1>
      <section aria-labelledby="service-name">
        <h2 id="service-name">Recruitment API</h2>
        <p>FastAPI and PostgreSQL</p>
        <div className="controls">
          <strong role="status" data-status={status}>{status}</strong>
          <button onClick={checkAgain} disabled={status === "Checking"}>Check again</button>
        </div>
      </section>
    </main>
  );
}

const path = window.location.pathname.replace(/\/$/, "");
const pages = new Map([
  ["/register", { title: "Create account", content: <AccountForm register /> }],
  ["/login", { title: "Log in", content: <AccountForm register={false} /> }],
  ["/account", { title: "My account", content: <Account /> }],
  ["/jobs", { title: "Browse jobs", content: <JobList /> }],
  ["/employer/jobs", { title: "Manage jobs", content: <SignedIn role="Employer">{() => <JobList employer />}</SignedIn> }],
  ["/employer/jobs/new", { title: "Create job", content: <SignedIn role="Employer">{() => <JobForm />}</SignedIn> }],
  ["/me/applications", { title: "My applications", content: <SignedIn role="Candidate">{() => <MyApplications />}</SignedIn> }],
]);
const detail = /^\/jobs\/(\d+)$/.exec(path);
const edit = /^\/employer\/jobs\/(\d+)\/edit$/.exec(path);
const applicants = /^\/employer\/jobs\/(\d+)\/applications$/.exec(path);
let page = pages.get(path) ?? { title: "Service status", content: <ServiceStatus /> };
if (detail) page = { title: "Job details", content: <JobDetails id={detail[1]} /> };
if (edit) page = { title: "Edit job", content: <SignedIn role="Employer">{user => <EditJob id={edit[1]} user={user} />}</SignedIn> };
if (applicants) page = { title: "Applicants", content: <SignedIn role="Employer">{() => <JobApplicants id={applicants[1]} />}</SignedIn> };
document.title = `${page.title} · JobBoard`;

// Recheck session storage when browser history restores a previously logged-in page.
window.addEventListener("pageshow", event => {
  if (event.persisted) window.location.reload();
});

createRoot(document.getElementById("root")!).render(
  <>
    <header>
      <a className="brand" href="/">JobBoard</a>
      <nav aria-label="Main navigation">
        <a href="/jobs">Browse jobs</a>
        {readSession() ? <a href="/account">My account</a> : <>
          <a href="/login">Log in</a><a href="/register">Create account</a>
        </>}
      </nav>
    </header>
    {page.content}
  </>
);
