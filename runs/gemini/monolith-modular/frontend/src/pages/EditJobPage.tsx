import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { ApiError } from "../api/client";
import { fetchJobById, updateJob } from "../api/jobs";
import { JobForm, type JobFormValues } from "../components/jobs/JobForm";
import { Alert } from "../components/ui/Alert";
import { Card } from "../components/ui/Card";
import { LoadingState } from "../components/ui/LoadingState";
import { useAuth } from "../hooks/useAuth";
import { usePageTitle } from "../hooks/usePageTitle";
import type { Job } from "../types/jobs";
import styles from "./JobFormPage.module.css";

export function EditJobPage() {
  usePageTitle("Edit job posting");
  const { id } = useParams<{ id: string }>();
  const { token, user } = useAuth();
  const navigate = useNavigate();

  const [job, setJob] = useState<Job | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setLoadError("Invalid job identifier.");
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    setLoadError(null);

    void fetchJobById(id, controller.signal, token)
      .then((fetched) => {
        if (!controller.signal.aborted) {
          setJob(fetched);
        }
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setLoadError(
          error instanceof ApiError && error.status === 404
            ? "The requested job posting was not found."
            : "Unable to load this job posting for editing.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [id, token]);

  async function handleSubmit(values: JobFormValues) {
    if (!token || !id) {
      return;
    }
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      const updated = await updateJob(token, id, {
        title: values.title,
        company_name: values.company_name,
        description: values.description,
        location: values.location,
        work_mode: values.work_mode,
        employment_type: values.employment_type,
        status: values.status,
      });
      navigate("/employer/jobs", {
        replace: true,
        state: { notice: `Changes to "${updated.title}" have been saved.` },
      });
    } catch (error) {
      setSubmitError(
        error instanceof ApiError
          ? error.message
          : "Unable to save changes right now. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  const isForeignJob = Boolean(job && user && job.employer_id !== user.id);

  return (
    <div className={styles.page}>
      <Link to="/employer/jobs" className={styles.backLink}>
        &larr; Back to employer dashboard
      </Link>

      {isLoading && (
        <LoadingState
          title="Loading job posting"
          message="Preparing the job details for editing."
        />
      )}

      {!isLoading && loadError && (
        <Alert tone="danger" title="Unable to edit job" message={loadError} role="alert" />
      )}

      {!isLoading && isForeignJob && (
        <Card as="section" ariaLabelledBy="edit-restricted-heading">
          <h1 id="edit-restricted-heading" className={styles.title}>
            Access restricted
          </h1>
          <Alert
            tone="danger"
            title="Not your job posting"
            message="Employers can only edit or close their own job postings."
            role="alert"
          />
        </Card>
      )}

      {!isLoading && job && !isForeignJob && (
        <Card as="section" ariaLabelledBy="edit-job-heading">
          <div className={styles.header}>
            <h1 id="edit-job-heading" className={styles.title}>
              Edit job posting
            </h1>
            <p className={styles.subtitle}>
              Update job details or change the posting status between Published and Closed.
            </p>
          </div>

          <JobForm
            mode="edit"
            initialValues={{
              title: job.title,
              company_name: job.company_name,
              description: job.description,
              location: job.location,
              work_mode: job.work_mode,
              employment_type: job.employment_type,
              status: job.status,
            }}
            isSubmitting={isSubmitting}
            submitError={submitError}
            onSubmit={handleSubmit}
            cancelTo="/employer/jobs"
          />
        </Card>
      )}
    </div>
  );
}
