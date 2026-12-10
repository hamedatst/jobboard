import { LogOut } from "lucide-react";
import { Loading } from "../Feedback";
import type { AuthState } from "./session";

type Props = {
  state: Exclude<AuthState, { kind: "guest" }>;
  retry: () => void;
  logout: () => void;
};

export default function AccountSummary({ state, retry, logout }: Props) {
  return (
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
      {state.kind === "checking" && <Loading>Loading your account…</Loading>}
      {state.kind === "offline" && (
        <p role="alert">We couldn’t load your account. Check your connection and try again.</p>
      )}
      <div className="actions">
        {state.kind === "offline" && (
          <button type="button" onClick={retry}>
            Try again
          </button>
        )}
        <button type="button" className="secondary" onClick={() => logout()}>
          <LogOut aria-hidden="true" size={18} />
          Log out
        </button>
      </div>
    </>
  );
}
