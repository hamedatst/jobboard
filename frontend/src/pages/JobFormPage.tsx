import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ApiError, extractApiErrorMessage } from "../api/client";
import { createJob, fetchJobById, updateJob } from "../api/jobs";
import { JobForm, type JobFormValues } from "../components/jobs/JobForm";
import { Alert } from "../components/ui/Alert";
import { Card } from "../components/ui/Card";
import { Spinner } from "../components/ui/Spinner";
import { useAuth } from "../hooks/useAuth";
import type { Job } from "../types/job";
import styles from "./JobFormPage.module.css";

const EMPTY_FORM_VALUES: JobFormValues = {
  title: "",
  company_name: "",
  location: "",
  work_mode: "Remote",
  employment_type: "Full-time",
  description: "",
  status: "Published",
};

export interface JobFormPageProps {
  mode: "create" | "edit";
}

export function JobFormPage({ mode }: JobFormPageProps) {
  const { id } = useParams();
  const { token, user } = useAuth();
  const navigate = useNavigate();

  const [existingJob, setExistingJob] = useState<Job | null>(null);
  const [isLoadingJob, setIsLoadingJob] = useState(mode === "edit");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [notOwner, setNotOwner] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== "edit") {
      setIsLoadingJob(false);
      return;
    }
    if (!id) {
      setNotFound(true);
      setIsLoadingJob(false);
      return;
    }

    const controller = new AbortController();
    let isActive = true;

    async function loadExisting(jobId: string) {
      setIsLoadingJob(true);
      setLoadError(null);
      setNotFound(false);
      setNotOwner(false);
      try {
        const fetched = await fetchJobById(jobId, controller.signal, token);
        if (!isActive || controller.signal.aborted) {
          return;
        }
        if (user && fetched.employer_id !== user.id) {
          setNotOwner(true);
          return;
        }
        setExistingJob(fetched);
      } catch (error: unknown) {
        if (!isActive || controller.signal.aborted) {
          return;
        }
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        if (error instanceof ApiError && (error.status === 404 || error.status === 422)) {
          setNotFound(true);
        } else {
          setLoadError(extractApiErrorMessage(error, "Unable to load this job for editing."));
        }
      } finally {
        if (isActive && !controller.signal.aborted) {
          setIsLoadingJob(false);
        }
      }
    }

    void loadExisting(id);
    return () => {
      isActive = false;
      controller.abort();
    };
  }, [mode, id, user, token]);

  async function handleSubmit(values: JobFormValues) {
    if (!token) {
      setSubmitError("Your session is unavailable. Please log in again.");
      return;
    }

    setSubmitError(null);
    setIsSubmitting(true);
    try {
      if (mode === "create") {
        const created = await createJob(token, {
          title: values.title,
          company_name: values.company_name,
          location: values.location,
          work_mode: values.work_mode,
          employment_type: values.employment_type,
          description: values.description,
        });
        navigate("/employer/jobs", {
          replace: true,
          state: { successMessage: `"${created.title}" has been published.` },
        });
      } else if (existingJob) {
        const updated = await updateJob(token, existingJob.id, {
          title: values.title,
          company_name: values.company_name,
          location: values.location,
          work_mode: values.work_mode,
          employment_type: values.employment_type,
          description: values.description,
          status: values.status,
        });
        navigate("/employer/jobs", {
          replace: true,
          state: { successMessage: `Changes to "${updated.title}" have been saved.` },
        });
      }
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 403) {
        setSubmitError("You do not have permission to modify this job posting.");
      } else if (error instanceof ApiError && error.status === 422) {
        setSubmitError(
          extractApiErrorMessage(error, "Please review the job posting fields and try again.")
        );
      } else {
        setSubmitError(
          extractApiErrorMessage(error, "Unable to save the job posting right now.")
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isLoadingJob) {
    return (
      <div className={styles.page}>
        <Card aria-busy="true">
          <div className={styles.loadingBox}>
            <Spinner label="Loading job details" />
            <span>Loading job posting…</span>
          </div>
        </Card>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className={styles.page}>
        <Card>
          <h1 className={styles.title}>Job posting not found</h1>
          <p className={styles.subtitle}>The job posting you requested could not be found.</p>
          <div className={styles.actions}>
            <Link to="/employer/jobs" className={styles.linkButton}>
              Back to my jobs
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  if (notOwner) {
    return (
      <div className={styles.page}>
        <Card>
          <h1 className={styles.title}>Access restricted</h1>
          <Alert variant="warning" title="Ownership required">
            You can only edit job postings created by your own employer account.
          </Alert>
          <div className={styles.actions}>
            <Link to="/employer/jobs" className={styles.linkButton}>
              Back to my jobs
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className={styles.page}>
        <Alert variant="error" title="Could not load job posting">
          {loadError}
        </Alert>
        <Link to="/employer/jobs" className={styles.backLink}>
          ← Back to my jobs
        </Link>
      </div>
    );
  }

  const initialValues: JobFormValues =
    mode === "edit" && existingJob
      ? {
          title: existingJob.title,
          company_name: existingJob.company_name,
          location: existingJob.location,
          work_mode: existingJob.work_mode,
          employment_type: existingJob.employment_type,
          description: existingJob.description,
          status: existingJob.status,
        }
      : EMPTY_FORM_VALUES;

  return (
    <div className={styles.page}>
      <Link to="/employer/jobs" className={styles.backLink}>
        ← Back to my jobs
      </Link>

      <Card aria-labelledby="job-form-heading" aria-busy={isSubmitting}>
        <div className={styles.header}>
          <h1 id="job-form-heading" className={styles.title}>
            {mode === "create" ? "Post a new job" : "Edit job posting"}
          </h1>
          <p className={styles.subtitle}>
            {mode === "create"
              ? "New job postings are published immediately and appear in public search."
              : "Update job details or change the posting status."}
          </p>
        </div>

        <JobForm
          key={mode === "edit" && existingJob ? `edit-${existingJob.id}` : "create"}
          mode={mode}
          initialValues={initialValues}
          isSubmitting={isSubmitting}
          submitError={submitError}
          onSubmit={handleSubmit}
          cancelTo="/employer/jobs"
        />
      </Card>
    </div>
  );
}
