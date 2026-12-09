import { ArrowUpRight, CircleUserRound } from "lucide-react";
import Brand from "./Brand";
import type { AuthState, pageFor } from "./accounts/session";

type Props = {
  state: AuthState;
  page: ReturnType<typeof pageFor>;
  links: { login: string; register: string };
  skip: () => void;
};

export default function SiteHeader({ state, page, links, skip }: Props) {
  return (
    <header className="site-header">
      <button type="button" className="skip" onClick={skip}>
        Skip to main content
      </button>
      <div className="container site-bar">
        <a href="#/jobs" aria-label="JobBoard home">
          <Brand />
        </a>
        <nav aria-label="Main">
          <a
            href="#/jobs"
            aria-current={page === "jobs" ? "page" : page === "detail" ? "location" : undefined}
          >
            Find jobs
          </a>
          {state.kind === "signedIn" && state.user.role === "Candidate" && (
            <a href="#/me/applications" aria-current={page === "applications" ? "page" : undefined}>
              My applications
            </a>
          )}
          {state.kind === "signedIn" && state.user.role === "Employer" && (
            <a
              href="#/employer/jobs"
              aria-current={
                page === "employer" ? "page" : page === "applicants" ? "location" : undefined
              }
            >
              My jobs
            </a>
          )}
          {state.kind === "guest" ? (
            <>
              <a
                className="account-link"
                href={links.login}
                aria-current={page === "login" ? "page" : undefined}
              >
                Log in
              </a>
              <a
                className="button join"
                href={links.register}
                aria-current={page === "register" ? "page" : undefined}
              >
                Create account <ArrowUpRight size={17} aria-hidden="true" />
              </a>
            </>
          ) : (
            <a
              className="account-link"
              href="#/account"
              aria-current={page === "account" ? "page" : undefined}
            >
              <CircleUserRound size={20} aria-hidden="true" />
              My account
            </a>
          )}
        </nav>
      </div>
    </header>
  );
}
