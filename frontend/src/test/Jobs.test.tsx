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
  title: "Senior Platform Engineer",
  company_name: "Nordic Cloud",
  description:
    "Build resilient distributed systems and developer tooling in Python, FastAPI, and PostgreSQL.",
  location: "Berlin, Germany",
  work_mode: "Remote",
  employment_type: "Full-time",
  status: "Published",
  created_at: "2026-12-26T10:00:00+00:00",
  updated_at: "2026-12-26T10:00:00+00:00",
};

describe("M3 job postings, search, details, and employer management", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("supports public browsing, search/filters, pagination, and opening job details", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/health") {
        return createJsonResponse({ status: "ok", database: "ok" }, 200);
      }
      if (url === "/api/jobs/42") {
        return createJsonResponse(SAMPLE_JOB, 200);
      }
      if (url.startsWith("/api/jobs")) {
        return createJsonResponse(
          { items: [SAMPLE_JOB], page: 1, page_size: 10, total: 12 },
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
      expect(screen.getByText("Senior Platform Engineer")).toBeInTheDocument();
    });
    expect(screen.getByText("12 jobs found")).toBeInTheDocument();

    await user.type(screen.getByLabelText(/title or company/i), "Nordic");
    await user.type(screen.getByLabelText(/location/i), "Berlin");
    await user.selectOptions(screen.getByLabelText(/work mode/i), "Remote");
    await user.selectOptions(screen.getByLabelText(/employment type/i), "Full-time");
    await user.click(screen.getByRole("button", { name: /search jobs/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/jobs?q=Nordic&location=Berlin&work_mode=Remote&employment_type=Full-time&page=1&page_size=10",
        expect.objectContaining({ method: "GET" }),
      );
    });

    await user.click(screen.getByRole("button", { name: /next page/i }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/jobs?q=Nordic&location=Berlin&work_mode=Remote&employment_type=Full-time&page=2&page_size=10",
        expect.objectContaining({ method: "GET" }),
      );
    });

    await user.click(screen.getByRole("link", { name: /senior platform engineer/i }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Senior Platform Engineer" })).toBeInTheDocument();
    });
    expect(screen.getByText(SAMPLE_JOB.description)).toBeInTheDocument();
  });

  it("allows an employer to create a job and close it from the employer dashboard", async () => {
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
      if (url === "/api/jobs" && method === "POST") {
        return createJsonResponse(SAMPLE_JOB, 201);
      }
      if (url.startsWith("/api/employer/jobs")) {
        return createJsonResponse(
          { items: [SAMPLE_JOB], page: 1, page_size: 10, total: 1 },
          200,
        );
      }
      if (url === "/api/jobs/42" && method === "PATCH") {
        return createJsonResponse({ ...SAMPLE_JOB, status: "Closed" }, 200);
      }
      return createJsonResponse({}, 404);
    });

    render(
      <MemoryRouter initialEntries={["/employer/jobs/new"]}>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /post a new job/i })).toBeInTheDocument();
    });

    // Submit empty form to confirm inline validation
    await user.click(screen.getByRole("button", { name: /publish job/i }));
    expect(screen.getByText(/job title must be between 3 and 120/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/job title/i), SAMPLE_JOB.title);
    await user.type(screen.getByLabelText(/company name/i), SAMPLE_JOB.company_name);
    await user.type(screen.getByLabelText(/location/i), SAMPLE_JOB.location);
    await user.type(screen.getByLabelText(/job description/i), SAMPLE_JOB.description);
    await user.click(screen.getByRole("button", { name: /publish job/i }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /employer job dashboard/i })).toBeInTheDocument();
    });
    expect(screen.getByText("Published")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /close job/i }));
    await waitFor(() => {
      expect(screen.getByText("Closed")).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/jobs/42",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ status: "Closed" }),
      }),
    );
  });

  it("blocks candidates from employer job routes and prevents editing another employer's job", async () => {
    window.localStorage.setItem("jobboard_access_token", "candidate-jwt");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      createJsonResponse({ id: 9, email: "cand@example.test", role: "Candidate" }, 200),
    );

    render(
      <MemoryRouter initialEntries={["/employer/jobs"]}>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /access restricted/i })).toBeInTheDocument();
    });

    // Now test another employer visiting edit page of a job they do not own
    window.localStorage.setItem("jobboard_access_token", "other-employer-jwt");
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/auth/me") {
        return createJsonResponse(
          { id: 99, email: "other@example.test", role: "Employer" },
          200,
        );
      }
      if (url === "/api/jobs/42") {
        return createJsonResponse(SAMPLE_JOB, 200);
      }
      return createJsonResponse({}, 404);
    });

    render(
      <MemoryRouter initialEntries={["/employer/jobs/42/edit"]}>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/not your job posting/i)).toBeInTheDocument();
    });
  });

  it("shows a retryable error on network failure and recovers on same-query Search jobs or Retry search", async () => {
    const user = userEvent.setup();
    let jobsAttempts = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/health") {
        return createJsonResponse({ status: "ok", database: "ok" }, 200);
      }
      if (url.startsWith("/api/jobs")) {
        jobsAttempts += 1;
        if (jobsAttempts === 1) {
          return createJsonResponse({ items: [SAMPLE_JOB], page: 1, page_size: 10, total: 1 }, 200);
        }
        if (jobsAttempts === 2 || jobsAttempts === 4) {
          throw new TypeError("Failed to fetch");
        }
        return createJsonResponse({ items: [SAMPLE_JOB], page: 1, page_size: 10, total: 1 }, 200);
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

    // Submit a search while network is down (attempt #2 fails)
    await user.type(screen.getByLabelText(/title or company/i), "Nordic");
    await user.click(screen.getByRole("button", { name: /search jobs/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/could not load jobs/i);
    });
    expect(screen.getByRole("button", { name: /retry search/i })).toBeInTheDocument();

    // Repeating "Search jobs" with the exact same text recovers (attempt #3 succeeds)
    await user.click(screen.getByRole("button", { name: /search jobs/i }));
    await waitFor(() => {
      expect(screen.getByText(SAMPLE_JOB.title)).toBeInTheDocument();
    });

    // Trigger another network failure (attempt #4 fails) and recover via "Retry search" (attempt #5 succeeds)
    await user.click(screen.getByRole("button", { name: /search jobs/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /retry search/i })).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /retry search/i }));
    await waitFor(() => {
      expect(screen.getByText(SAMPLE_JOB.title)).toBeInTheDocument();
    });
  });
});
