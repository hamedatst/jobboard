import { BriefcaseBusiness, Pencil, Plus, Users } from "lucide-react";
import { EmptyState, Loading, Notice, StatusBadge } from "../Feedback";
import { useMutation } from "../useMutation";
import { useLayoutEffect, useRef, useState } from "react";
import { LoadError, Pagination } from "../ListControls";
import { getJobs, saveJob } from "./api";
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
  const { busy, error, clearError, run } = useMutation(logout);
  const [message, setMessage] = useState("");
  const returnFocus = useRef<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (closing !== null) {
      confirmButton.current?.focus();
      return;
    }
    // The editor and confirmation replace their triggers. Focus the new DOM node on return.
    if (returnFocus.current) {
      const trigger = document.getElementById(returnFocus.current);
      returnFocus.current = null;
      if (trigger) {
        trigger.focus();
        return;
      }
    }
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [editor, closing]);

  function showEditor(next: Editor | null) {
    setEditor(next);
    setClosing(null);
    clearError();
    setMessage("");
  }

  function cancelEditor() {
    returnFocus.current = editor?.kind === "edit" ? "edit-job-" + editor.job.id : "post-job";
    showEditor(null);
  }

  function submit(fields: Fields, job?: Job) {
    if (!job) return save(fields);
    const changes = Object.fromEntries(
      Object.entries(fields).filter(([key, value]) => job[key as keyof Fields] !== value),
    );
    if (Object.keys(changes).length === 0) {
      cancelEditor();
      return;
    }
    return save(changes, job.id);
  }

  async function save(fields: Partial<Fields> | { status: "Closed" }, id?: number) {
    const saved = await run((signal) => saveJob(token, signal, fields, id));
    if (!saved) return;
    const action = "status" in fields ? "closed" : id ? "updated" : "published";
    showEditor(null);
    setMessage(`“${saved.title}” ${action}.`);
    reload();
  }

  if (editor) {
    const job = editor.kind === "edit" ? editor.job : undefined;
    return (
      <JobForm
        job={job}
        busy={busy}
        error={error?.message ?? ""}
        onSave={(fields) => submit(fields, job)}
        onCancel={cancelEditor}
      />
    );
  }

  return (
    <>
      <div className="jobs-heading">
        <div>
          <h1 tabIndex={-1} ref={heading}>
            My jobs
          </h1>
          <p>Manage your postings and review applicants.</p>
        </div>
        <button
          id="post-job"
          type="button"
          disabled={busy}
          onClick={() => showEditor({ kind: "create" })}
        >
          <Plus aria-hidden="true" size={19} />
          Post a job
        </button>
      </div>
      {message && <Notice>{message}</Notice>}
      {result.state === "loading" && <Loading>Loading your jobs…</Loading>}
      {result.state === "error" && <LoadError error={result.error} retry={reload} />}
      {result.state === "ready" && (
        <>
          {result.data.items.length === 0 && (
            <EmptyState
              icon={BriefcaseBusiness}
              title={page > 1 ? "No jobs on this page" : "You haven’t posted any jobs yet"}
            >
              {page === 1 && <p>Choose “Post a job” to publish your first opening.</p>}
            </EmptyState>
          )}
          {result.data.items.map((job) => (
            <article className="job-card employer-job" key={job.id} aria-label={job.title}>
              <JobSummary job={job} />
              <details>
                <summary>Job description</summary>
                <p className="description">{job.description}</p>
              </details>
              <div className="management">
                <StatusBadge value={job.status} />
                {closing === job.id ? (
                  <div className="job-actions closure">
                    <strong id={"confirm-" + job.id}>
                      Close this job to new applications? Existing applications will stay available.
                    </strong>
                    <button
                      type="button"
                      className="confirm"
                      ref={confirmButton}
                      aria-describedby={"confirm-" + job.id}
                      disabled={busy}
                      onClick={() => save({ status: "Closed" }, job.id)}
                    >
                      {busy ? "Closing…" : "Confirm closure"}
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      disabled={busy}
                      onClick={() => {
                        returnFocus.current = "close-job-" + job.id;
                        setClosing(null);
                        clearError();
                      }}
                    >
                      Cancel
                    </button>
                    {error && <div role="alert">{error.message}</div>}
                  </div>
                ) : (
                  <div className="job-actions">
                    <a
                      className="button secondary"
                      href={
                        `#/employer/jobs/${job.id}/applications` +
                        (page > 1 ? "?jobs_page=" + page : "")
                      }
                    >
                      <Users size={17} aria-hidden="true" />
                      View applicants
                    </a>
                    <button
                      id={"edit-job-" + job.id}
                      type="button"
                      className="secondary"
                      disabled={busy}
                      onClick={() => showEditor({ kind: "edit", job })}
                    >
                      <Pencil size={16} aria-hidden="true" />
                      Edit job
                    </button>
                    {job.status === "Published" && (
                      <button
                        id={"close-job-" + job.id}
                        type="button"
                        className="secondary close-job"
                        disabled={busy}
                        onClick={() => {
                          setClosing(job.id);
                          clearError();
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
