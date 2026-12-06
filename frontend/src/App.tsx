import { useEffect, useRef, useState } from "react";
import AccountForm from "./accounts/AccountForm";
import { pageFor } from "./accounts/session";
import { useAccount } from "./accounts/useAccount";
import Brand from "./Brand";
import ConnectionStatus from "./ConnectionStatus";
import illustration from "./briefcase.svg";

const titles = {
  login: "Log in",
  register: "Create an account",
  account: "My account",
  status: "Connection status",
};

export default function App() {
  const [hash, setHash] = useState(window.location.hash);
  const { state, registered, loggedIn, logout } = useAccount();
  const page = pageFor(hash, state);
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    const navigate = () => setHash(window.location.hash);
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);

  useEffect(() => {
    document.title = titles[page] + " · JobBoard";
    main.current?.focus();
  }, [page]);

  return (
    <main className="connection" ref={main} tabIndex={-1}>
      <section className="content">
        <header>
          <Brand />
          {page === "status" ? (
            state.kind === "guest" ? (
              <nav aria-label="Account">
                <a href="#/login">Log in</a>
                <a href="#/register">Create account</a>
              </nav>
            ) : <a href="#/account">My account</a>
          ) : <a href="#/status">Connection status</a>}
        </header>

        {page === "status" ? <ConnectionStatus /> : state.kind === "guest" ? (
          <AccountForm key={page} registering={page === "register"}
            email={state.email} message={state.message}
            onRegistered={registered} onLogin={loggedIn} />
        ) : state.kind === "signedIn" ? (
          <>
            <h1>My account</h1>
            <p role="status" className="intro">You’re logged in to JobBoard.</p>
            <dl>
              <dt>Email address</dt>
              <dd>{state.user.email}</dd>
              <dt>Account type</dt>
              <dd>{state.user.role}</dd>
            </dl>
            <button type="button" onClick={() => logout()}>Log out</button>
          </>
        ) : (
          <>
            <h1>My account</h1>
            {state.kind === "checking" ? <p role="status">Loading your account…</p> : (
              <>
                <p role="alert">We couldn’t load your account. Check your connection and try again.</p>
                <button type="button" onClick={() => loggedIn(state.session)}>Try again</button>
              </>
            )}
            <button className="secondary" type="button" onClick={() => logout()}>Log out</button>
          </>
        )}
      </section>
      <div className="art">
        <img src={illustration} alt="" width="320" height="280" />
      </div>
    </main>
  );
}
