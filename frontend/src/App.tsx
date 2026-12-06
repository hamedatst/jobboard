import { useEffect, useState } from "react";
import { getHealth, type Health } from "./health";
import illustration from "./briefcase.svg";

type ConnectionState = Health | "checking";

const messages = {
  checking: {
    title: "Checking connection",
    detail: "Waiting for a response from JobBoard.",
    action: "Checking…",
  },
  ready: {
    title: "All systems ready",
    detail: "JobBoard is connected to the server and database.",
    action: "Check again",
  },
  unavailable: {
    title: "Service unavailable",
    detail: "JobBoard can’t reach the database. Try again in a moment.",
    action: "Try again",
  },
  unreachable: {
    title: "Connection failed",
    detail: "JobBoard couldn’t reach the server. Check your connection and try again.",
    action: "Try again",
  },
} satisfies Record<ConnectionState, { title: string; detail: string; action: string }>;

export default function App() {
  const [state, setState] = useState<ConnectionState>("checking");

  useEffect(() => {
    if (state !== "checking") return;
    const controller = new AbortController();
    getHealth(controller.signal).then((result) => {
      if (!controller.signal.aborted) setState(result);
    });
    return () => controller.abort();
  }, [state]);

  const { title, detail, action } = messages[state];
  return (
    <main className="connection">
      <div className="content">
        <div className="brand">
          <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
            <rect width="32" height="32" rx="9" fill="currentColor" />
            <path d="M12 11V9a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M6 16q10 6 20 0M16 17v4"
              fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" />
            <rect x="6" y="11" width="20" height="13" rx="3" fill="none" stroke="white" strokeWidth="2" />
          </svg>
          JobBoard
        </div>
        <div role="status" aria-atomic="true">
          <h1>{title}</h1>
          <p>{detail}</p>
        </div>
        <button
          type="button"
          aria-disabled={state === "checking"}
          onClick={state === "checking" ? undefined : () => setState("checking")}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
            strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 10a8 8 0 1 0-1 6M20 4v6h-6" />
          </svg>
          {action}
        </button>
      </div>
      <div className="art">
        <img src={illustration} alt="" width="320" height="280" />
      </div>
    </main>
  );
}
