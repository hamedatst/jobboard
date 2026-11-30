import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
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
    <>
      <header>JobBoard</header>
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
    </>
  );
}

createRoot(document.getElementById("root")!).render(<ServiceStatus />);
