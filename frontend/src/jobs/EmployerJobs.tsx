import { useEffect, useRef, useState } from "react";
import { LoadError, Pagination } from "../ListControls";
import { getJobs, JobError, saveJob } from "./api";
import JobForm from "./JobForm";
import { JobSummary } from "./JobSummary";
import { pageLink, type Fields, type Job } from "./model";
import { useResource } from "../useResource";

type Props = { token: string; page: number; logout: (message: string) => void };
type Editor = { kind: "create" } | { kind: "edit"; job: Job };

export default function EmployerJobs({ token, page, logout }: Props) {
  const path = pageLink("/employer/jobs", new URLSearchParams(), page);
  const { result, reload } = useResource(getJobs, path, token, logout);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [closing, setClosing] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const request = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  useEffect(() => confirmButton.current?.focus(), [closing]);

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus();
  }, [editor]);

  function showEditor(next: Editor | null) {
    setEditor(next);
    setClosing(null);
    setError("");
    setMessage("");
  }

  function submit(fields: Fields, job?: Job) {
    if (!job) return save(fields);
    const changes = Object.fromEntries(
      Object.entries(fields).filter(([key, value]) => job[key as keyof Fields] !== value),
    );
    if (Object.keys(changes).length === 0) {
      showEditor(null);
      return;
    }
    return save(changes, job.id);
  }

  async function save(fields: Partial<Fields> | { status: "Closed" }, id?: number) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    try {
      const saved = await saveJob(token, controller.signal, fields, id);
      if (controller.signal.aborted) return;
      const action = "status" in fields ? "closed" : id ? "updated" : "published";
      showEditor(null);
      setMessage(`“${saved.title}” ${action}.`);
      reload();
      heading.current?.focus();
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (failure instanceof JobError && failure.status === 401) logout(failure.message);
      else setError(failure instanceof JobError ? failure.message : "Please try again.");
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  if (editor) {
    const job = editor.kind === "edit" ? editor.job : undefined;
    return (
      <JobForm
        job={job}
        busy={busy}
        error={error}
        onSave={(fields) => submit(fields, job)}
        onCancel={() => showEditor(null)}
      />
    );
  }

  return (
    <>
      <div className="jobs-heading">
        <h1 tabIndex={-1} ref={heading}>
          My jobs
        </h1>
        <button disabled={busy} onClick={() => showEditor({ kind: "create" })}>
          Post a job
        </button>
      </div>
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {result.state === "loading" && <p role="status">Loading your jobs…</p>}
      {result.state === "error" && <LoadError error={result.error} retry={reload} />}
      {result.state === "ready" && (
        <>
          {result.data.items.length === 0 && (
            <div className="empty">
              <h2>{page > 1 ? "No jobs on this page" : "You haven’t posted any jobs yet"}</h2>
            </div>
          )}
          {result.data.items.map((job) => (
            <article className="job-card" key={job.id} aria-label={job.title}>
              <JobSummary job={job} />
              <details>
                <summary>Job description</summary>
                <p className="description">{job.description}</p>
              </details>
              <div className="management">
                <span className={"posting-status " + job.status.toLowerCase()}>{job.status}</span>
                {closing === job.id ? (
                  <div className="job-actions">
                    <strong>Remove this job from public listings?</strong>
                    <button
                      ref={confirmButton}
                      disabled={busy}
                      onClick={() => save({ status: "Closed" }, job.id)}
                    >
                      {busy ? "Closing…" : "Confirm closure"}
                    </button>
                    <button className="secondary" disabled={busy} onClick={() => setClosing(null)}>
                      Cancel
                    </button>
                    {error && <div role="alert">{error}</div>}
                  </div>
                ) : (
                  <div className="job-actions">
                    <a href={`#/employer/jobs/${job.id}/applications`}>View applicants</a>
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() => showEditor({ kind: "edit", job })}
                    >
                      Edit job
                    </button>
                    {job.status === "Published" && (
                      <button
                        className="secondary close-job"
                        disabled={busy}
                        onClick={() => {
                          setClosing(job.id);
                          setError("");
                          setMessage("");
                        }}
                      >
                        Close job
                      </button>
                    )}
                  </div>
                )}
              </div>
            </article>
          ))}
          <Pagination data={result.data} path="#/employer/jobs" />
        </>
      )}
    </>
  );
}
