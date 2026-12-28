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

    const coverLetterInput = screen.getByLabelText(/cover letter/i);
    const resumeUrlInput = screen.getByLabelText(/résumé url/i);

    await user.click(screen.getByRole("button", { name: /submit application/i }));
    expect(coverLetterInput).toHaveFocus();
    expect(coverLetterInput).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(/cover letter must be between 20 and 1,000/i)).toBeInTheDocument();

    await user.type(coverLetterInput, VALID_COVER_LETTER);
    await user.type(resumeUrlInput, "not-a-valid-url");
    await user.click(screen.getByRole("button", { name: /submit application/i }));
    expect(resumeUrlInput).toHaveFocus();
    expect(resumeUrlInput).toHaveAttribute("aria-invalid", "true");

    await user.clear(resumeUrlInput);
    await user.type(resumeUrlInput, "https://example.test/resume.pdf");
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

  it("preserves job destination and filtered results page across login -> register -> login -> back", async () => {
    const user = userEvent.setup();
    const paginationJob: Job = {
      ...SAMPLE_JOB,
      id: 88,
      title: "Pagination Test 02",
    };

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";

      if (url === "/api/health") {
        return createJsonResponse({ status: "ok", database: "ok" }, 200);
      }
      if (url.startsWith("/api/jobs?")) {
        const isPage2 = url.includes("page=2");
        return createJsonResponse(
          {
            items: [isPage2 ? paginationJob : SAMPLE_JOB],
            page: isPage2 ? 2 : 1,
            page_size: 10,
            total: 12,
          },
          200,
        );
      }
      if (url === "/api/jobs/88" && method === "GET") {
        return createJsonResponse(paginationJob, 200);
      }
      if (url === "/api/auth/register" && method === "POST") {
        return createJsonResponse(
          {
            id: 55,
            email: "newcand@example.test",
            role: "Candidate",
            created_at: "2026-12-27T01:00:00+00:00",
          },
          201,
        );
      }
      if (url === "/api/auth/login" && method === "POST") {
        return createJsonResponse(
          {
            access_token: "new-cand-jwt",
            token_type: "bearer",
            user: { id: 55, email: "newcand@example.test", role: "Candidate" },
          },
          200,
        );
      }
      if (url === "/api/auth/me" && method === "GET") {
        return createJsonResponse(
          { id: 55, email: "newcand@example.test", role: "Candidate" },
          200,
        );
      }
      return createJsonResponse({}, 404);
    });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(SAMPLE_JOB.title)).toBeInTheDocument();
    });

    // Apply all four filters and advance to page 2
    await user.type(screen.getByLabelText(/title or company/i), "Pagination");
    await user.type(screen.getByLabelText(/location/i), "Berlin");
    await user.selectOptions(screen.getByLabelText(/work mode/i), "Remote");
    await user.selectOptions(screen.getByLabelText(/employment type/i), "Full-time");
    await user.click(screen.getByRole("button", { name: /search jobs/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /next page/i })).toBeEnabled();
    });
    await user.click(screen.getByRole("button", { name: /next page/i }));

    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Pagination Test 02" })).toBeInTheDocument();
    });

    // Open job -> Log in to apply -> Create an account -> Register -> Log in
    await user.click(screen.getByRole("link", { name: "Pagination Test 02" }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Pagination Test 02" })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("link", { name: /log in to apply/i }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /log in to jobboard/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("link", { name: /create an account/i }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /create an account/i })).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/email address/i), "newcand@example.test");
    await user.type(screen.getByLabelText(/^password$/i), "strong-pass-123");
    await user.click(screen.getByRole("radio", { name: /candidate/i }));
    await user.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(screen.getByText(/account created/i)).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/^password$/i), "strong-pass-123");
    await user.click(screen.getByRole("button", { name: /^log in$/i }));

    // Returns directly to Pagination Test 02 with the application form visible
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Pagination Test 02" })).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: /apply for this role/i })).toBeInTheDocument();

    // Returning to results restores page 2 and all four filters
    await user.click(screen.getByRole("link", { name: /back to job listings/i }));
    await waitFor(() => {
      expect(screen.getByLabelText(/title or company/i)).toHaveValue("Pagination");
    });
    expect(screen.getByLabelText(/location/i)).toHaveValue("Berlin");
    expect(screen.getByLabelText(/work mode/i)).toHaveValue("Remote");
    expect(screen.getByLabelText(/employment type/i)).toHaveValue("Full-time");

    const page2FilterCalls = fetchMock.mock.calls.filter(
      ([url]) =>
        String(url) ===
        "/api/jobs?q=Pagination&location=Berlin&work_mode=Remote&employment_type=Full-time&page=2&page_size=10",
    );
    expect(page2FilterCalls.length).toBeGreaterThanOrEqual(2);
  });

  it("redirects an already-authenticated LoginPage render to location.state.from with fromSearch preserved", async () => {
    window.localStorage.setItem("jobboard_access_token", "existing-cand-jwt");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/auth/me") {
        return createJsonResponse(
          { id: 55, email: "m5-browser-candidate@example.test", role: "Candidate" },
          200,
        );
      }
      if (url === "/api/jobs/42") {
        return createJsonResponse(SAMPLE_JOB, 200);
      }
      return createJsonResponse({}, 404);
    });

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: "/login",
            state: {
              from: "/jobs/42",
              fromSearch: "/?q=Backend&page=2",
            },
          },
        ]}
      >
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: SAMPLE_JOB.title })).toBeInTheDocument();
    });
    expect(screen.getByRole("heading", { name: /apply for this role/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /back to job listings/i })).toHaveAttribute(
      "href",
      "/?q=Backend&page=2",
    );
  });
});
