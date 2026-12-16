import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../App";
import type { Job } from "../types/job";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const SAMPLE_JOB: Job = {
  id: 201,
  employer_id: 7,
  title: "Full-Stack Engineer",
  company_name: "Ferrara Cloud",
  description:
    "Build reliable FastAPI and React applications in a collaborative engineering team.",
  location: "Ferrara, Italy",
  work_mode: "Remote",
  employment_type: "Full-time",
  status: "Published",
  created_at: "2026-12-15T10:00:00+00:00",
  updated_at: "2026-12-15T10:00:00+00:00",
};

describe("M4 application submission, candidate tracking, and employer review", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("allows a Candidate to validate and submit an application on /jobs/:id", async () => {
    window.localStorage.setItem("jobboard_access_token", "cand.jwt.token");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url === "/api/auth/me") {
        return Promise.resolve(
          jsonResponse({
            id: 22,
            email: "cand@example.com",
            role: "Candidate",
            created_at: "2026-12-15T08:00:00+00:00",
          })
        );
      }
      if (url === "/api/jobs/201") {
        return Promise.resolve(jsonResponse(SAMPLE_JOB));
      }
      if (url === "/api/jobs/201/applications" && init?.method === "POST") {
        return Promise.resolve(
          jsonResponse(
            {
              id: 501,
              job_id: 201,
              candidate_id: 22,
              cover_letter:
                "I bring strong experience in Python, TypeScript, and PostgreSQL development.",
              resume_url: "https://example.com/resume.pdf",
              status: "Submitted",
              created_at: "2026-12-15T12:00:00+00:00",
              updated_at: "2026-12-15T12:00:00+00:00",
            },
            201
          )
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/jobs/201"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(
      await screen.findByRole("heading", { name: "Apply for Full-Stack Engineer" })
    ).toBeInTheDocument();

    // Trigger client-side validation errors first (M6-07: focus moves to first invalid field)
    const coverLetterInput = screen.getByLabelText(/Cover letter/i);
    const resumeUrlInput = screen.getByLabelText(/Résumé URL/i);
    await user.type(coverLetterInput, "Too short");
    await user.type(resumeUrlInput, "ftp://invalid.example/cv.pdf");
    await user.click(screen.getByRole("button", { name: "Submit application" }));

    expect(screen.getByText(/Cover letter must be at least 20 characters/i)).toBeInTheDocument();
    expect(screen.getByText(/Enter a valid absolute HTTP or HTTPS URL/i)).toBeInTheDocument();
    expect(coverLetterInput).toHaveFocus();
    expect(coverLetterInput).toHaveAttribute("aria-invalid", "true");
    expect(coverLetterInput.getAttribute("aria-describedby")).toContain(
      "application-cover-letter-error"
    );
    expect(resumeUrlInput).toHaveAttribute("aria-invalid", "true");
    expect(resumeUrlInput.getAttribute("aria-describedby")).toContain(
      "application-resume-url-error"
    );

    // Fix fields and submit
    await user.clear(screen.getByLabelText(/Cover letter/i));
    await user.type(
      screen.getByLabelText(/Cover letter/i),
      "I bring strong experience in Python, TypeScript, and PostgreSQL development."
    );
    await user.clear(screen.getByLabelText(/Résumé URL/i));
    await user.type(screen.getByLabelText(/Résumé URL/i), "https://example.com/resume.pdf");
    await user.click(screen.getByRole("button", { name: "Submit application" }));

    expect(await screen.findByText("Application submitted")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View my applications" })).toHaveAttribute(
      "href",
      "/applications"
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/jobs/201/applications",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("displays an error alert when duplicate application returns 409", async () => {
    window.localStorage.setItem("jobboard_access_token", "cand.jwt.token");
    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url === "/api/auth/me") {
        return Promise.resolve(
          jsonResponse({
            id: 22,
            email: "cand@example.com",
            role: "Candidate",
            created_at: "2026-12-15T08:00:00+00:00",
          })
        );
      }
      if (url === "/api/jobs/201") {
        return Promise.resolve(jsonResponse(SAMPLE_JOB));
      }
      if (url === "/api/jobs/201/applications" && init?.method === "POST") {
        return Promise.resolve(
          jsonResponse({ detail: "You have already applied to this job posting." }, 409)
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/jobs/201"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(
      await screen.findByRole("heading", { name: "Apply for Full-Stack Engineer" })
    ).toBeInTheDocument();
    await user.type(
      screen.getByLabelText(/Cover letter/i),
      "I have already applied to this position earlier today."
    );
    await user.click(screen.getByRole("button", { name: "Submit application" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You have already applied to this job posting."
    );
  });

  it("shows Candidate applications dashboard including retained applications for closed jobs", async () => {
    window.localStorage.setItem("jobboard_access_token", "cand.jwt.token");
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url === "/api/auth/me") {
        return Promise.resolve(
          jsonResponse({
            id: 22,
            email: "cand@example.com",
            role: "Candidate",
            created_at: "2026-12-15T08:00:00+00:00",
          })
        );
      }
      if (url.startsWith("/api/me/applications")) {
        return Promise.resolve(
          jsonResponse({
            items: [
              {
                id: 501,
                job_id: 201,
                candidate_id: 22,
                job_title: "Full-Stack Engineer",
                company_name: "Ferrara Cloud",
                job_status: "Closed",
                cover_letter: "Excited to contribute to the backend and frontend systems.",
                resume_url: "https://example.com/cv.pdf",
                status: "Reviewed",
                created_at: "2026-12-15T12:00:00+00:00",
                updated_at: "2026-12-15T13:00:00+00:00",
              },
            ],
            page: 1,
            page_size: 10,
            total: 1,
          })
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    render(
      <MemoryRouter initialEntries={["/applications"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(await screen.findByRole("heading", { name: "My Applications" })).toBeInTheDocument();
    expect(await screen.findByText("Full-Stack Engineer")).toBeInTheDocument();
    expect(screen.getByText("Reviewed")).toBeInTheDocument();
    expect(screen.getByText("Job closed")).toBeInTheDocument();
    const candidateArticle = screen.getByRole("article");
    const submittedTime = candidateArticle.querySelector("time");
    expect(submittedTime).not.toBeNull();
    expect(submittedTime).toHaveAttribute("datetime", "2026-12-15T12:00:00+00:00");
    expect(screen.getByRole("link", { name: "Open résumé link" })).toHaveAttribute(
      "href",
      "https://example.com/cv.pdf"
    );
  });

  it("allows owning Employer to view applicants and update application status to Reviewed", async () => {
    window.localStorage.setItem("jobboard_access_token", "emp.jwt.token");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url === "/api/auth/me") {
        return Promise.resolve(
          jsonResponse({
            id: 7,
            email: "owner@ferraracloud.example",
            role: "Employer",
            created_at: "2026-12-15T08:00:00+00:00",
          })
        );
      }
      if (url === "/api/jobs/201") {
        return Promise.resolve(jsonResponse(SAMPLE_JOB));
      }
      if (url.startsWith("/api/jobs/201/applications")) {
        return Promise.resolve(
          jsonResponse({
            items: [
              {
                id: 501,
                job_id: 201,
                candidate_id: 22,
                candidate_email: "applicant@example.com",
                cover_letter: "Strong experience with FastAPI, React, and PostgreSQL.",
                resume_url: "https://example.com/applicant-cv.pdf",
                status: "Submitted",
                created_at: "2026-12-15T12:00:00+00:00",
                updated_at: "2026-12-15T12:00:00+00:00",
              },
            ],
            page: 1,
            page_size: 10,
            total: 1,
          })
        );
      }
      if (url === "/api/applications/501/status" && init?.method === "PATCH") {
        return Promise.resolve(
          jsonResponse({
            id: 501,
            job_id: 201,
            candidate_id: 22,
            cover_letter: "Strong experience with FastAPI, React, and PostgreSQL.",
            resume_url: "https://example.com/applicant-cv.pdf",
            status: "Reviewed",
            created_at: "2026-12-15T12:00:00+00:00",
            updated_at: "2026-12-15T14:00:00+00:00",
          })
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/employer/jobs/201/applicants"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(
      await screen.findByRole("heading", { name: "Applicants — Full-Stack Engineer" })
    ).toBeInTheDocument();
    expect(screen.getByText("applicant@example.com")).toBeInTheDocument();
    const applicantTime = screen.getByRole("article").querySelector("time");
    expect(applicantTime).not.toBeNull();
    expect(applicantTime).toHaveAttribute("datetime", "2026-12-15T12:00:00+00:00");
    expect(
      screen.getByRole("link", { name: "https://example.com/applicant-cv.pdf" })
    ).toBeInTheDocument();

    const statusSelect = screen.getByLabelText(/Review status for applicant@example.com/i);
    await user.selectOptions(statusSelect, "Reviewed");
    await user.click(screen.getByRole("button", { name: "Update status" }));

    expect(
      await screen.findByText(/Updated status for applicant@example.com to Reviewed/i)
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/applications/501/status",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ status: "Reviewed" }),
      })
    );
  });

  it("enforces role and ownership access restrictions on /applications and /employer/jobs/:id/applicants", async () => {
    // 1. Employer visiting Candidate dashboard /applications
    window.localStorage.setItem("jobboard_access_token", "emp.jwt.token");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({
        id: 7,
        email: "owner@ferraracloud.example",
        role: "Employer",
        created_at: "2026-12-15T08:00:00+00:00",
      })
    );

    const { unmount } = render(
      <MemoryRouter initialEntries={["/applications"]}>
        <AppRoutes />
      </MemoryRouter>
    );
    expect(await screen.findByRole("heading", { name: "Access restricted" })).toBeInTheDocument();
    unmount();

    // 2. Non-owning Employer getting 403 on /employer/jobs/201/applicants
    window.localStorage.setItem("jobboard_access_token", "other-emp.jwt.token");
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url === "/api/auth/me") {
        return Promise.resolve(
          jsonResponse({
            id: 99,
            email: "other@example.com",
            role: "Employer",
            created_at: "2026-12-15T08:00:00+00:00",
          })
        );
      }
      if (url.startsWith("/api/jobs/201/applications")) {
        return Promise.resolve(jsonResponse({ detail: "Insufficient permissions." }, 403));
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    render(
      <MemoryRouter initialEntries={["/employer/jobs/201/applicants"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Access restricted" })).toBeInTheDocument();
    });
  });

  it("preserves selected job through register and login and restores filtered page 2 on return (M5-04)", async () => {
    const pagedJob: Job = {
      ...SAMPLE_JOB,
      id: 302,
      title: "Pagination Test 02",
      location: "Rome, Italy",
    };

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.startsWith("/api/jobs?")) {
        return Promise.resolve(
          jsonResponse({
            items: [pagedJob],
            page: 2,
            page_size: 10,
            total: 12,
          })
        );
      }
      if (url === "/api/jobs/302") {
        return Promise.resolve(jsonResponse(pagedJob));
      }
      if (url === "/api/auth/register" && init?.method === "POST") {
        return Promise.resolve(
          jsonResponse(
            {
              id: 55,
              email: "newcand@example.com",
              role: "Candidate",
              created_at: "2026-12-15T12:00:00+00:00",
            },
            201
          )
        );
      }
      if (url === "/api/auth/login" && init?.method === "POST") {
        return Promise.resolve(
          jsonResponse({
            access_token: "cand.jwt.token",
            token_type: "bearer",
            expires_in: 3600,
            user: {
              id: 55,
              email: "newcand@example.com",
              role: "Candidate",
              created_at: "2026-12-15T12:00:00+00:00",
            },
          })
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter
        initialEntries={[
          "/?q=Pagination&location=Rome&work_mode=Remote&employment_type=Full-time&page=2",
        ]}
      >
        <AppRoutes />
      </MemoryRouter>
    );

    // 1. Guest opens job from page 2 of filtered results
    expect(await screen.findByText("Pagination Test 02")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Pagination Test 02" }));

    expect(
      await screen.findByRole("heading", { name: "Pagination Test 02" })
    ).toBeInTheDocument();

    // 2. Guest clicks Create candidate account -> registers -> logs in
    await user.click(screen.getByRole("link", { name: "Create candidate account" }));
    expect(await screen.findByRole("heading", { name: "Create an account" })).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Email address/i), "newcand@example.com");
    await user.type(screen.getByLabelText(/^Password/i), "Password123!");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("heading", { name: "Log in to JobBoard" })).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Password/i), "Password123!");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    // 3. Candidate lands directly back on Pagination Test 02 with the application form available
    expect(
      await screen.findByRole("heading", { name: "Pagination Test 02" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Apply for Pagination Test 02" })
    ).toBeInTheDocument();

    // 4. Returning to jobs preserves page 2 and all 4 filters
    await user.click(screen.getByRole("link", { name: /Back to jobs/i }));
    expect(await screen.findByText("Page 2 of 2")).toBeInTheDocument();
    expect(screen.getByLabelText("Keyword")).toHaveValue("Pagination");
    expect(screen.getByLabelText("Location")).toHaveValue("Rome");
    expect(screen.getByLabelText("Work mode")).toHaveValue("Remote");
    expect(screen.getByLabelText("Employment type")).toHaveValue("Full-time");

    const returnedJobsCalls = fetchMock.mock.calls.filter(
      ([input]) =>
        String(input) ===
        "/api/jobs?q=Pagination&location=Rome&work_mode=Remote&employment_type=Full-time&page=2&page_size=10"
    );
    expect(returnedJobsCalls.length).toBeGreaterThanOrEqual(2);
  });
});
