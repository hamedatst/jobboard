import { render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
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
    "Design and operate reliable Python backend services and PostgreSQL databases in production.",
  location: "Berlin, Germany",
  work_mode: "Remote",
  employment_type: "Full-time",
  status: "Published",
  created_at: "2026-12-26T10:00:00+00:00",
  updated_at: "2026-12-26T10:00:00+00:00",
};

async function expectNoAxeViolations(container: HTMLElement): Promise<void> {
  const results = await axe.run(container, {
    rules: {
      // jsdom does not implement layout/computed-color rendering for canvas contrast checks
      "color-contrast": { enabled: false },
    },
  });
  const summary = results.violations
    .map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.html).join(", ")})`)
    .join("\n");
  expect(results.violations, summary).toEqual([]);
}

function mockApiForRole(role: "Guest" | "Candidate" | "Employer"): void {
  if (role === "Candidate") {
    window.localStorage.setItem("jobboard_access_token", "cand-jwt");
  } else if (role === "Employer") {
    window.localStorage.setItem("jobboard_access_token", "emp-jwt");
  }

  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url === "/api/health") {
      return createJsonResponse({ status: "ok", database: "ok" }, 200);
    }
    if (url === "/api/auth/me") {
      if (role === "Candidate") {
        return createJsonResponse(
          {
            id: 12,
            email: "m6-candidate@example.test",
            role: "Candidate",
            created_at: "2026-12-26T09:00:00+00:00",
          },
          200,
        );
      }
      if (role === "Employer") {
        return createJsonResponse(
          {
            id: 7,
            email: "m6-employer@example.test",
            role: "Employer",
            created_at: "2026-12-26T09:00:00+00:00",
          },
          200,
        );
      }
      return createJsonResponse({ detail: "Unauthorized" }, 401);
    }
    if (url === "/api/jobs/42") {
      return createJsonResponse(SAMPLE_JOB, 200);
    }
    if (url.startsWith("/api/jobs/42/applications")) {
      return createJsonResponse(
        {
          items: [
            {
              id: 101,
              job_id: 42,
              candidate_id: 12,
              candidate_email: "m6-candidate@example.test",
              cover_letter:
                "I bring strong Python, FastAPI, TypeScript, and PostgreSQL experience.",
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
    if (url.startsWith("/api/jobs")) {
      return createJsonResponse({ items: [SAMPLE_JOB], page: 1, page_size: 10, total: 1 }, 200);
    }
    if (url.startsWith("/api/employer/jobs")) {
      return createJsonResponse({ items: [SAMPLE_JOB], page: 1, page_size: 10, total: 1 }, 200);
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
              cover_letter:
                "I bring strong Python, FastAPI, TypeScript, and PostgreSQL experience.",
              resume_url: "https://example.test/resume.pdf",
              status: "Reviewed",
              created_at: "2026-12-26T11:00:00+00:00",
              updated_at: "2026-12-26T12:00:00+00:00",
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
}

describe("M6 accessibility audit across all required pages (axe-core)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  const cases: Array<{
    name: string;
    path: string;
    role: "Guest" | "Candidate" | "Employer";
    readyHeading: RegExp;
  }> = [
    {
      name: "Public job listings and search",
      path: "/",
      role: "Guest",
      readyHeading: /connect employers and job seekers/i,
    },
    {
      name: "Job details (Candidate with apply form)",
      path: "/jobs/42",
      role: "Candidate",
      readyHeading: /senior platform engineer/i,
    },
    {
      name: "Login page",
      path: "/login",
      role: "Guest",
      readyHeading: /log in to jobboard/i,
    },
    {
      name: "Registration page",
      path: "/register",
      role: "Guest",
      readyHeading: /create an account/i,
    },
    {
      name: "Account overview",
      path: "/account",
      role: "Candidate",
      readyHeading: /account overview/i,
    },
    {
      name: "Candidate applications dashboard",
      path: "/me/applications",
      role: "Candidate",
      readyHeading: /my applications/i,
    },
    {
      name: "Employer job management dashboard",
      path: "/employer/jobs",
      role: "Employer",
      readyHeading: /employer job dashboard/i,
    },
    {
      name: "Create job form",
      path: "/employer/jobs/new",
      role: "Employer",
      readyHeading: /post a new job/i,
    },
    {
      name: "Edit job form",
      path: "/employer/jobs/42/edit",
      role: "Employer",
      readyHeading: /edit job posting/i,
    },
    {
      name: "Employer applicants list",
      path: "/employer/jobs/42/applicants",
      role: "Employer",
      readyHeading: /applicants for senior platform engineer/i,
    },
  ];

  for (const testCase of cases) {
    it(`has zero axe-core WCAG violations on: ${testCase.name}`, async () => {
      mockApiForRole(testCase.role);

      const { container } = render(
        <MemoryRouter initialEntries={[testCase.path]}>
          <App />
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(screen.getByRole("heading", { level: 1, name: testCase.readyHeading })).toBeInTheDocument();
      });

      await expectNoAxeViolations(container);
    });
  }
});
