import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Account } from "./Account";
import { AccountForm } from "./AccountForm";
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
]);
const page = pages.get(path) ?? { title: "Service status", content: <ServiceStatus /> };
document.title = `${page.title} · JobBoard`;

// Recheck session storage when browser history restores a previously logged-in page.
window.addEventListener("pageshow", event => {
  if (event.persisted) window.location.reload();
});

createRoot(document.getElementById("root")!).render(
  <>
    <header>
      <a className="brand" href="/">JobBoard</a>
      <nav aria-label="Account">
        {readSession() ? <a href="/account">My account</a> : <>
          <a href="/login">Log in</a><a href="/register">Create account</a>
        </>}
      </nav>
    </header>
    {page.content}
  </>
);
