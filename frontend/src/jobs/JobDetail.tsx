import { ArrowLeft, ArrowRight } from "lucide-react";
import type { AuthState } from "../accounts/session";
import ApplicationForm from "../applications/ApplicationForm";
import { Loading } from "../Feedback";
import { LoadError } from "../ListControls";
import { useResource } from "../useResource";
import { getJob } from "./api";
import { JobSummary } from "./JobSummary";
import { pageLink, pageNumber, searchParams } from "./model";

type Props = {
  id: number;
  params: URLSearchParams;
  state: AuthState;
  loginHref: string;
  logout: (message: string) => void;
};

export default function JobDetail({ id, params, state, loginHref, logout }: Props) {
  const { result, reload } = useResource(getJob, "/jobs/" + id);
  const job = result.state === "ready" ? result.data : null;
  const candidate = state.kind === "signedIn" && state.user.role === "Candidate";
  return (
    <>
      <a className="back-link" href={pageLink("#/jobs", searchParams(params), pageNumber(params))}>
        <ArrowLeft size={18} aria-hidden="true" />
        Back to jobs
      </a>
      {result.state === "loading" && <Loading>Loading job…</Loading>}
      {result.state === "error" && (
        <LoadError error={result.error} retry={reload} heading="Job details" />
      )}
      {job && (
        <div className={"detail-layout" + (candidate ? " with-form" : "")}>
          <article className="job-card job-detail">
            <JobSummary job={job} detail />
            <h2>Job description</h2>
            <p className="description">{job.description}</p>
            {state.kind === "guest" && (
              <a className="button apply-link" href={loginHref}>
                Log in as a candidate to apply
                <ArrowRight size={18} aria-hidden="true" />
              </a>
            )}
            {state.kind === "offline" && (
              <p role="alert">
                <a href="#/account">Reconnect your account</a> to apply.
              </p>
            )}
            {state.kind === "checking" && <Loading>Checking your account…</Loading>}
          </article>
          {candidate && (
            <ApplicationForm jobId={job.id} token={state.session.token} logout={logout} />
          )}
        </div>
      )}
    </>
  );
}
