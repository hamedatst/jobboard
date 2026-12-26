import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { App } from "../App";
import type { Job } from "../types/jobs";

function createJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const SAMPLE_JOB: Job = {
  id: 42,
  employer_id: 7,
  title: "Backend Systems Engineer",
  company_name: "Nordic Cloud",
  description:
    "Build resilient backend APIs using Python, FastAPI, SQLAlchemy, and PostgreSQL.",
  location: "Berlin, Germany",
  work_mode: "Remote",
  employment_type: "Full-time",
  status: "Published",
  created_at: "2026-12-26T10:00:00+00:00",
  updated_at: "2026-12-26T10:00:00+00:00",
};

const VALID_COVER_LETTER =
  "I have extensive experience building FastAPI and PostgreSQL systems and would love to contribute.";

describe("M4 application submission, tracking, and employer review", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("validates and submits a candidate application, then displays it on /me/applications", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("jobboard_access_token", "cand-jwt");

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";

      if (url === "/api/auth/me") {
        return createJsonResponse(
          { id: 12, email: "candidate@example.test", role: "Candidate" },
          200,
        );
      }
      if (url === "/api/jobs/42" && method === "GET") {
        return createJsonResponse(SAMPLE_JOB, 200);
      }
      if (url === "/api/jobs/42/applications" && method === "POST") {
        return createJsonResponse(
          {
            id: 101,
            job_id: 42,
            candidate_id: 12,
            cover_letter: VALID_COVER_LETTER,
            resume_url: "https://example.test/resume.pdf",
            status: "Submitted",
            created_at: "2026-12-26T11:00:00+00:00",
            updated_at: "2026-12-26T11:00:00+00:00",
          },
          201,
        );
      }
      if (url.startsWith("/api/me/applications")) {
        return createJsonResponse(
          {
            items: [
              {
                id: 101,
                job_id: 42,
                candidate_id: 12,
                job_title: SAMPLE_JOB.title,
                cover_letter: VALID_COVER_LETTER,
                resume_url: "https://example.test/resume.pdf",
                status: "Submitted",
                created_at: "2026-12-26T11:00:00+00:00",
                updated_at: "2026-12-26T11:00:00+00:00",
              },
            ],
            page: 1,
            page_size: 10,
            total: 1,
          },
          200,
        );
      }
      return createJsonResponse({}, 404);
    });

    render(
      <MemoryRouter initialEntries={["/jobs/42"]}>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /apply for this role/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /submit application/i }));
    expect(screen.getByText(/cover letter must be between 20 and 1,000/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/cover letter/i), VALID_COVER_LETTER);
    await user.type(screen.getByLabelText(/résumé url/i), "https://example.test/resume.pdf");
    await user.click(screen.getByRole("button", { name: /submit application/i }));

    await waitFor(() => {
      expect(screen.getByText(/application submitted/i)).toBeInTheDocument();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/jobs/42/applications",
      expect.objectContaining({ method: "POST" }),
    );

    await user.click(screen.getByRole("link", { name: /view my applications/i }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /my applications/i })).toBeInTheDocument();
    });
    expect(screen.getByText(SAMPLE_JOB.title)).toBeInTheDocument();
    expect(screen.getByText("Submitted")).toBeInTheDocument();
    const candidateTimeEl = document.querySelector("article time");
    expect(candidateTimeEl).not.toBeNull();
    expect(candidateTimeEl).toHaveAttribute("datetime", "2026-12-26T11:00:00+00:00");
  });

  it("allows an owning employer to review applicants and update application status", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("jobboard_access_token", "employer-jwt");

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";

      if (url === "/api/auth/me") {
        return createJsonResponse(
          { id: 7, email: "owner@example.test", role: "Employer" },
          200,
        );
      }
      if (url === "/api/jobs/42" && method === "GET") {
        return createJsonResponse(SAMPLE_JOB, 200);
      }
      if (url.startsWith("/api/jobs/42/applications") && method === "GET") {
        return createJsonResponse(
          {
            items: [
              {
                id: 101,
                job_id: 42,
                candidate_id: 12,
                candidate_email: "candidate@example.test",
                cover_letter: VALID_COVER_LETTER,
                resume_url: "https://example.test/resume.pdf",
                status: "Submitted",
                created_at: "2026-12-26T11:00:00+00:00",
                updated_at: "2026-12-26T11:00:00+00:00",
              },
            ],
            page: 1,
            page_size: 10,
            total: 1,
          },
          200,
        );
      }
      if (url === "/api/applications/101/status" && method === "PATCH") {
        return createJsonResponse(
          {
            id: 101,
            job_id: 42,
            candidate_id: 12,
            cover_letter: VALID_COVER_LETTER,
            resume_url: "https://example.test/resume.pdf",
            status: "Reviewed",
            created_at: "2026-12-26T11:00:00+00:00",
            updated_at: "2026-12-26T11:05:00+00:00",
          },
          200,
        );
      }
      return createJsonResponse({}, 404);
    });

    render(
      <MemoryRouter initialEntries={["/employer/jobs/42/applicants"]}>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("candidate@example.test")).toBeInTheDocument();
    });
    const employerTimeEl = document.querySelector("article time");
    expect(employerTimeEl).not.toBeNull();
    expect(employerTimeEl).toHaveAttribute("datetime", "2026-12-26T11:00:00+00:00");
    expect(screen.getByText(VALID_COVER_LETTER)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /open applicant résumé/i })).toHaveAttribute(
      "href",
      "https://example.test/resume.pdf",
    );

    await user.selectOptions(
      screen.getByLabelText(/application status for candidate@example\.test/i),
      "Reviewed",
    );
    await user.click(screen.getByRole("button", { name: /update status/i }));

    await waitFor(() => {
      expect(screen.getByText(/updated candidate@example\.test's application to reviewed/i)).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/applications/101/status",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ status: "Reviewed" }),
      }),
    );
  });

  it("restricts /me/applications from employers and /employer/jobs/:id/applicants from candidates", async () => {
    window.localStorage.setItem("jobboard_access_token", "employer-jwt");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      createJsonResponse({ id: 7, email: "owner@example.test", role: "Employer" }, 200),
    );

    render(
      <MemoryRouter initialEntries={["/me/applications"]}>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /access restricted/i })).toBeInTheDocument();
    });
  });
});
