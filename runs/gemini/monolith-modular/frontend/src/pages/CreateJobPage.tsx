import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { ApiError } from "../api/client";
import { createJob } from "../api/jobs";
import { JobForm, type JobFormValues } from "../components/jobs/JobForm";
import { Card } from "../components/ui/Card";
import { useAuth } from "../hooks/useAuth";
import { usePageTitle } from "../hooks/usePageTitle";
import styles from "./JobFormPage.module.css";

export function CreateJobPage() {
  usePageTitle("Post a new job");
  const { token } = useAuth();
  const navigate = useNavigate();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  async function handleSubmit(values: JobFormValues) {
    if (!token) {
      return;
    }
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      const created = await createJob(token, {
        title: values.title,
        company_name: values.company_name,
        description: values.description,
        location: values.location,
        work_mode: values.work_mode,
        employment_type: values.employment_type,
      });
      navigate("/employer/jobs", {
        replace: true,
        state: { notice: `"${created.title}" has been published.` },
      });
    } catch (error) {
      setSubmitError(
        error instanceof ApiError
          ? error.message
          : "Unable to publish this job right now. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className={styles.page}>
      <Link to="/employer/jobs" className={styles.backLink}>
        &larr; Back to employer dashboard
      </Link>

      <Card as="section" ariaLabelledBy="create-job-heading">
        <div className={styles.header}>
          <h1 id="create-job-heading" className={styles.title}>
            Post a new job
          </h1>
          <p className={styles.subtitle}>
            New job postings are published immediately and appear in public search results.
          </p>
        </div>

        <JobForm
          mode="create"
          isSubmitting={isSubmitting}
          submitError={submitError}
          onSubmit={handleSubmit}
          cancelTo="/employer/jobs"
        />
      </Card>
    </div>
  );
}
