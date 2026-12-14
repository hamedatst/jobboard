import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_TOKEN_STORAGE_KEY } from "./api/auth";
import { AppRoutes } from "./App";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AuthProvider } from "./context/AuthContext";

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("JobBoard M1 + M2 App", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it("renders accessible shell landmarks and healthy platform readiness state", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url === "/api/health") {
          return Promise.resolve(
            jsonResponse(
              {
                status: "ok",
                service: "jobboard-backend",
                database: "available",
                timestamp: "2026-12-14T15:00:00Z",
              },
              200,
            ),
          );
        }
        return Promise.resolve(
          jsonResponse({ items: [], page: 1, page_size: 10, total: 0 }, 200),
        );
      }),
    );

    render(
      <MemoryRouter
        initialEntries={["/"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "Skip to main content" })).toBeInTheDocument();
    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Primary navigation" })).toBeInTheDocument();
    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "JobBoard Recruitment Platform" }),
    ).toBeInTheDocument();

    expect(await screen.findByText("Operational")).toBeInTheDocument();
    expect(screen.getAllByText("Available")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Refresh status" })).toBeEnabled();
    const nav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(nav).getByRole("link", { name: "Jobs" })).toHaveAttribute("href", "/");
    expect(within(nav).getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
    expect(within(nav).getByRole("link", { name: "Register" })).toHaveAttribute(
      "href",
      "/register",
    );
  });

  it("shows degraded state on HTTP 503 and recovers cleanly on manual refresh", async () => {
    let healthCalls = 0;
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/health") {
        healthCalls += 1;
        if (healthCalls === 1) {
          return Promise.resolve(
            jsonResponse(
              {
                status: "degraded",
                service: "jobboard-backend",
                database: "unavailable",
                timestamp: "2026-12-14T15:01:00Z",
              },
              503,
            ),
          );
        }
        return Promise.resolve(
          jsonResponse(
            {
              status: "ok",
              service: "jobboard-backend",
              database: "available",
              timestamp: "2026-12-14T15:02:00Z",
            },
            200,
          ),
        );
      }
      return Promise.resolve(
        jsonResponse({ items: [], page: 1, page_size: 10, total: 0 }, 200),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(
      <MemoryRouter
        initialEntries={["/"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Degraded")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The backend API is reachable, but PostgreSQL is currently unavailable.",
    );

    await user.click(screen.getByRole("button", { name: "Refresh status" }));

    await waitFor(() => {
      expect(screen.getByText("Operational")).toBeInTheDocument();
    });
    expect(healthCalls).toBe(2);
  });

  it("shows clear error alert when backend is unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Network error")));

    render(
      <MemoryRouter
        initialEntries={["/"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Unreachable")).toBeInTheDocument();
    const alerts = screen.getAllByRole("alert");
    expect(
      alerts.some((el) =>
        el.textContent?.includes(
          "Unable to reach the backend API. Confirm the backend container is running.",
        ),
      ),
    ).toBe(true);
    expect(screen.getByRole("button", { name: "Refresh status" })).toBeEnabled();
  });

  it("validates registration inputs and completes registration -> login -> account flow", async () => {
    const registeredUser = {
      id: 10,
      email: "browser-candidate@example.test",
      role: "Candidate",
      created_at: "2026-12-14T15:10:00Z",
    };

    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/auth/register") {
        return Promise.resolve(jsonResponse(registeredUser, 201));
      }
      if (url === "/api/auth/login") {
        return Promise.resolve(
          jsonResponse(
            {
              access_token: "jwt-token-xyz",
              token_type: "bearer",
              expires_in: 3600,
              user: registeredUser,
            },
            200,
          ),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(
      <MemoryRouter
        initialEntries={["/register"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AppRoutes />
      </MemoryRouter>,
    );

    // Client-side validation rejects invalid email and short password before calling API
    await user.type(screen.getByLabelText("Email address"), "bad-email");
    await user.type(screen.getByLabelText("Password"), "short");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(screen.getByText("Enter a valid email address.")).toBeInTheDocument();
    expect(screen.getByText("Password must be at least 8 characters.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    // Valid Candidate registration with .test domain redirects to /login with confirmation
    await user.clear(screen.getByLabelText("Email address"));
    await user.type(
      screen.getByLabelText("Email address"),
      "browser-candidate@example.test",
    );
    await user.clear(screen.getByLabelText("Password"));
    await user.type(screen.getByLabelText("Password"), "CandidatePass123456");
    await user.click(screen.getByRole("radio", { name: /Candidate/i }));
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(
      await screen.findByRole("heading", { level: 1, name: "Sign in to JobBoard" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Account created for browser-candidate@example.test (Candidate).",
    );
    expect(screen.getByLabelText("Email address")).toHaveValue("");

    // Sign in stores token and navigates to /account
    await user.type(
      screen.getByLabelText("Email address"),
      "browser-candidate@example.test",
    );
    await user.type(screen.getByLabelText("Password"), "CandidatePass123456");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    expect(
      await screen.findByRole("heading", { level: 1, name: "Account Overview" }),
    ).toBeInTheDocument();
    expect(screen.getByText("browser-candidate@example.test")).toBeInTheDocument();
    expect(window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY)).toBe("jwt-token-xyz");
  });

  it("displays duplicate email error on 409 and invalid credentials error on 401", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/auth/register") {
        return Promise.resolve(
          jsonResponse({ detail: "An account with this email already exists." }, 409),
        );
      }
      return Promise.resolve(jsonResponse({ detail: "Invalid email or password." }, 401));
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(
      <MemoryRouter
        initialEntries={["/register"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AppRoutes />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText("Email address"), "dup@example.com");
    await user.type(screen.getByLabelText("Password"), "ValidPassword123");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "An account with this email already exists.",
    );

    await user.click(screen.getByRole("link", { name: "Sign in" }));
    await user.type(screen.getByLabelText("Email address"), "dup@example.com");
    await user.type(screen.getByLabelText("Password"), "WrongPassword123");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid email or password.");
    expect(window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it("restores session via GET /api/auth/me, supports logout, and protects /account", async () => {
    window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, "persisted-jwt-token");
    const candidateUser = {
      id: 5,
      email: "cand@example.com",
      role: "Candidate",
      created_at: "2026-12-14T14:00:00Z",
    };

    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/auth/me") {
        return Promise.resolve(jsonResponse(candidateUser, 200));
      }
      return Promise.resolve(jsonResponse({}, 404));
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(
      <MemoryRouter
        initialEntries={["/account"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "Account Overview" }),
    ).toBeInTheDocument();
    expect(screen.getByText("cand@example.com")).toBeInTheDocument();

    // Verify session button triggers fresh GET /api/auth/me
    await user.click(screen.getByRole("button", { name: "Verify session" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Current account session verified with GET /api/auth/me.",
    );

    // Log out clears token and redirects to /login
    await user.click(screen.getAllByRole("button", { name: "Log out" })[0]!);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Sign in to JobBoard" }),
    ).toBeInTheDocument();
    expect(window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY)).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("You have been logged out.");
  });

  it("redirects unauthenticated access on protected routes and enforces role guards", async () => {
    // 1. Unauthenticated /account redirects to /login
    render(
      <MemoryRouter
        initialEntries={["/account"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "Sign in to JobBoard" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Please log in to access that page.");

    // 2. Role guard denies Candidate accessing Employer-only route
    window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, "candidate-token");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse(
          {
            id: 9,
            email: "cand@example.com",
            role: "Candidate",
            created_at: "2026-12-14T14:00:00Z",
          },
          200,
        ),
      ),
    );

    render(
      <MemoryRouter
        initialEntries={["/employer-area"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AuthProvider>
          <Routes>
            <Route
              path="/employer-area"
              element={
                <ProtectedRoute allowedRoles={["Employer"]}>
                  <div>Employer secret area</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "Insufficient permissions" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Employer secret area")).not.toBeInTheDocument();
  });

  it("clears expired token on 401 during session restore", async () => {
    window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, "expired-token");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ detail: "Invalid or expired access token." }, 401)),
    );

    render(
      <MemoryRouter
        initialEntries={["/account"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "Sign in to JobBoard" }),
    ).toBeInTheDocument();
    expect(window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it("supports public job search, filtering, pagination, and job details", async () => {
    const sampleJob = {
      id: 7,
      employer_id: 2,
      title: "Senior FastAPI Developer",
      company_name: "Nordic Cloud",
      description:
        "Build reliable recruitment APIs with FastAPI, SQLAlchemy, and PostgreSQL.",
      location: "Berlin",
      work_mode: "Remote",
      employment_type: "Full-time",
      status: "Published",
      created_at: "2026-12-14T12:00:00Z",
      updated_at: "2026-12-14T12:00:00Z",
    };

    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/health") {
        return Promise.resolve(
          jsonResponse(
            {
              status: "ok",
              service: "jobboard-backend",
              database: "available",
              timestamp: "2026-12-14T15:00:00Z",
            },
            200,
          ),
        );
      }
      if (url === "/api/jobs/7") {
        return Promise.resolve(jsonResponse(sampleJob, 200));
      }
      if (url.startsWith("/api/jobs")) {
        const parsed = new URL(url, "http://localhost");
        if (parsed.searchParams.get("q") === "Nonexistent") {
          return Promise.resolve(
            jsonResponse({ items: [], page: 1, page_size: 10, total: 0 }, 200),
          );
        }
        return Promise.resolve(
          jsonResponse({ items: [sampleJob], page: 1, page_size: 10, total: 15 }, 200),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(
      <MemoryRouter
        initialEntries={["/"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Senior FastAPI Developer")).toBeInTheDocument();
    expect(screen.getByText("15 published jobs")).toBeInTheDocument();
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/jobs?page=2&page_size=10",
        expect.anything(),
      );
    });

    await user.type(screen.getByLabelText("Title or company"), "Nonexistent");
    await user.click(screen.getByRole("button", { name: "Search" }));
    expect(
      await screen.findByText(
        "No published jobs match your current search or filter criteria.",
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Reset search" }));
    expect(await screen.findByText("Senior FastAPI Developer")).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "View details" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Senior FastAPI Developer" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Build reliable recruitment APIs with FastAPI, SQLAlchemy, and PostgreSQL.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Edit job posting" })).not.toBeInTheDocument();
  });

  it("enforces employer role and supports job creation, editing, and closure", async () => {
    window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, "emp-token");
    const employerUser = {
      id: 2,
      email: "owner@example.test",
      role: "Employer",
      created_at: "2026-12-14T10:00:00Z",
    };
    const jobsStore = [
      {
        id: 11,
        employer_id: 2,
        title: "Existing Job",
        company_name: "Acme Corp",
        description:
          "Maintain backend services and PostgreSQL databases cleanly across releases.",
        location: "Remote",
        work_mode: "Remote",
        employment_type: "Full-time",
        status: "Published",
        created_at: "2026-12-14T11:00:00Z",
        updated_at: "2026-12-14T11:00:00Z",
      },
    ];

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";
      if (url === "/api/auth/me") {
        return Promise.resolve(jsonResponse(employerUser, 200));
      }
      if (url.startsWith("/api/employer/jobs")) {
        return Promise.resolve(
          jsonResponse(
            { items: [...jobsStore], page: 1, page_size: 10, total: jobsStore.length },
            200,
          ),
        );
      }
      if (url === "/api/jobs" && method === "POST") {
        const body = JSON.parse(String(init?.body)) as Record<string, string>;
        const created = {
          id: 12,
          employer_id: 2,
          title: body.title ?? "",
          company_name: body.company_name ?? "",
          description: body.description ?? "",
          location: body.location ?? "",
          work_mode: body.work_mode ?? "Remote",
          employment_type: body.employment_type ?? "Full-time",
          status: "Published",
          created_at: "2026-12-14T12:00:00Z",
          updated_at: "2026-12-14T12:00:00Z",
        };
        jobsStore.unshift(created);
        return Promise.resolve(jsonResponse(created, 201));
      }
      if (url === "/api/jobs/11" && method === "GET") {
        return Promise.resolve(jsonResponse(jobsStore[jobsStore.length - 1], 200));
      }
      if (url === "/api/jobs/11" && method === "PATCH") {
        const patch = JSON.parse(String(init?.body)) as Record<string, string>;
        const target = jobsStore.find((j) => j.id === 11);
        if (target) {
          Object.assign(target, patch);
          return Promise.resolve(jsonResponse({ ...target }, 200));
        }
      }
      return Promise.resolve(jsonResponse({}, 404));
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(
      <MemoryRouter
        initialEntries={["/employer/jobs"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "My Job Postings" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Existing Job")).toBeInTheDocument();

    // Navigate to create job form and verify client-side validation first
    await user.click(screen.getByRole("link", { name: "Post a new job" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Post a New Job" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Publish job" }));
    expect(screen.getByText("Title must be between 3 and 120 characters.")).toBeInTheDocument();
    expect(
      screen.getByText("Description must be between 30 and 5,000 characters."),
    ).toBeInTheDocument();

    // Submit valid job
    await user.type(screen.getByLabelText("Job title"), "Frontend Lead");
    await user.type(screen.getByLabelText("Company name"), "Acme Corp");
    await user.type(screen.getByLabelText("Location"), "Milan");
    await user.selectOptions(screen.getByLabelText("Work mode"), "Hybrid");
    await user.selectOptions(screen.getByLabelText("Employment type"), "Full-time");
    await user.type(
      screen.getByLabelText("Description"),
      "Lead React and TypeScript architecture with strong accessibility standards.",
    );
    await user.click(screen.getByRole("button", { name: "Publish job" }));

    expect(
      await screen.findByRole("heading", { level: 1, name: "My Job Postings" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      'Published job posting "Frontend Lead".',
    );
    expect(screen.getByText("Frontend Lead")).toBeInTheDocument();

    // Close Existing Job from dashboard
    const existingItem = screen.getByText("Existing Job").closest("li");
    expect(existingItem).not.toBeNull();
    await user.click(within(existingItem!).getByRole("button", { name: "Close job" }));
    expect(await screen.findByText("Closed")).toBeInTheDocument();

    // Owner can open Edit Job on a closed job with bearer authentication
    await user.click(within(existingItem!).getByRole("link", { name: "Edit job" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Edit Job Posting" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Status")).toHaveValue("Closed");
  });

  it("denies Candidate access to employer job management pages", async () => {
    window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, "cand-token");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse(
          {
            id: 9,
            email: "cand@example.test",
            role: "Candidate",
            created_at: "2026-12-14T10:00:00Z",
          },
          200,
        ),
      ),
    );

    render(
      <MemoryRouter
        initialEntries={["/employer/jobs"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "Insufficient permissions" }),
    ).toBeInTheDocument();
  });

  it("allows Candidate to submit application, prevents duplicate 409, and tracks applications", async () => {
    window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, "cand-token");
    const candidateUser = {
      id: 9,
      email: "cand@example.test",
      role: "Candidate",
      created_at: "2026-12-14T10:00:00Z",
    };
    const job = {
      id: 7,
      employer_id: 2,
      title: "Senior FastAPI Developer",
      company_name: "Nordic Cloud",
      description:
        "Build reliable recruitment APIs with FastAPI, SQLAlchemy, and PostgreSQL.",
      location: "Berlin",
      work_mode: "Remote",
      employment_type: "Full-time",
      status: "Published",
      created_at: "2026-12-14T12:00:00Z",
      updated_at: "2026-12-14T12:00:00Z",
    };
    const candidateApps: Array<Record<string, unknown>> = [];

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";
      if (url === "/api/auth/me") {
        return Promise.resolve(jsonResponse(candidateUser, 200));
      }
      if (url === "/api/jobs/7" && method === "GET") {
        return Promise.resolve(jsonResponse(job, 200));
      }
      if (url === "/api/jobs/7/applications" && method === "POST") {
        if (candidateApps.length > 0) {
          return Promise.resolve(
            jsonResponse({ detail: "You have already applied for this job posting." }, 409),
          );
        }
        const body = JSON.parse(String(init?.body)) as {
          cover_letter: string;
          resume_url: string | null;
        };
        const created = {
          id: 31,
          job_id: 7,
          candidate_id: 9,
          cover_letter: body.cover_letter,
          resume_url: body.resume_url,
          status: "Submitted",
          created_at: "2026-12-14T16:10:00Z",
          updated_at: "2026-12-14T16:10:00Z",
        };
        candidateApps.push({
          ...created,
          job_title: job.title,
          company_name: job.company_name,
          job_status: "Closed",
        });
        return Promise.resolve(jsonResponse(created, 201));
      }
      if (url.startsWith("/api/me/applications")) {
        return Promise.resolve(
          jsonResponse(
            {
              items: candidateApps,
              page: 1,
              page_size: 10,
              total: candidateApps.length,
            },
            200,
          ),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(
      <MemoryRouter
        initialEntries={["/jobs/7"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("heading", { level: 2, name: "Apply for Senior FastAPI Developer" }),
    ).toBeInTheDocument();

    // Client-side validation rejects short cover letter and bad resume URL
    await user.type(screen.getByLabelText("Cover letter"), "Too short");
    await user.type(screen.getByLabelText("Résumé URL (optional)"), "ftp://bad-scheme.test/cv");
    await user.click(screen.getByRole("button", { name: "Submit application" }));

    expect(
      screen.getByText("Cover letter must be between 20 and 1,000 characters."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Résumé URL must be a valid HTTP or HTTPS URL."),
    ).toBeInTheDocument();

    // Valid submission succeeds
    await user.clear(screen.getByLabelText("Cover letter"));
    await user.type(
      screen.getByLabelText("Cover letter"),
      "I have built production FastAPI and React applications for several years.",
    );
    await user.clear(screen.getByLabelText("Résumé URL (optional)"));
    await user.type(
      screen.getByLabelText("Résumé URL (optional)"),
      "https://example.test/candidate-cv.pdf",
    );
    await user.click(screen.getByRole("button", { name: "Submit application" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Application submitted!");

    // Duplicate submission displays 409 conflict alert
    await user.type(
      screen.getByLabelText("Cover letter"),
      "Attempting a second submission to the same job posting.",
    );
    await user.click(screen.getByRole("button", { name: "Submit application" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You have already applied for this job posting.",
    );

    // Navigate to Candidate applications dashboard (retained even when job is Closed)
    await user.click(screen.getByRole("link", { name: "View my applications" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "My Applications" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Senior FastAPI Developer")).toBeInTheDocument();
    expect(screen.getByText("Submitted")).toBeInTheDocument();
    expect(screen.getByText("Posting status: Closed")).toBeInTheDocument();
    const candidateTimeEl = document.querySelector('time[datetime="2026-12-14T16:10:00Z"]');
    expect(candidateTimeEl).not.toBeNull();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View submitted résumé" })).toHaveAttribute(
      "href",
      "https://example.test/candidate-cv.pdf",
    );
  });

  it("allows Employer to review applicants and update application status", async () => {
    window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, "emp-token");
    const employerUser = {
      id: 2,
      email: "owner@example.test",
      role: "Employer",
      created_at: "2026-12-14T10:00:00Z",
    };
    const job = {
      id: 11,
      employer_id: 2,
      title: "Backend Engineer",
      company_name: "Acme Corp",
      description:
        "Maintain backend services and PostgreSQL databases cleanly across releases.",
      location: "Remote",
      work_mode: "Remote",
      employment_type: "Full-time",
      status: "Published",
      created_at: "2026-12-14T11:00:00Z",
      updated_at: "2026-12-14T11:00:00Z",
    };
    let appStatus = "Submitted";

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";
      if (url === "/api/auth/me") {
        return Promise.resolve(jsonResponse(employerUser, 200));
      }
      if (url === "/api/jobs/11" && method === "GET") {
        return Promise.resolve(jsonResponse(job, 200));
      }
      if (url.startsWith("/api/jobs/11/applications") && method === "GET") {
        return Promise.resolve(
          jsonResponse(
            {
              items: [
                {
                  id: 41,
                  job_id: 11,
                  candidate_id: 9,
                  candidate_email: "cand@example.test",
                  cover_letter: "Excited to contribute to Acme Corp backend systems.",
                  resume_url: "https://example.test/resume.pdf",
                  status: appStatus,
                  created_at: "2026-12-14T15:00:00Z",
                  updated_at: "2026-12-14T15:00:00Z",
                },
              ],
              page: 1,
              page_size: 10,
              total: 1,
            },
            200,
          ),
        );
      }
      if (url === "/api/applications/41/status" && method === "PATCH") {
        const body = JSON.parse(String(init?.body)) as { status: string };
        appStatus = body.status;
        return Promise.resolve(
          jsonResponse(
            {
              id: 41,
              job_id: 11,
              candidate_id: 9,
              cover_letter: "Excited to contribute to Acme Corp backend systems.",
              resume_url: "https://example.test/resume.pdf",
              status: appStatus,
              created_at: "2026-12-14T15:00:00Z",
              updated_at: "2026-12-14T15:05:00Z",
            },
            200,
          ),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(
      <MemoryRouter
        initialEntries={["/employer/jobs/11/applicants"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "Applicants for Backend Engineer" }),
    ).toBeInTheDocument();
    expect(screen.getByText("cand@example.test")).toBeInTheDocument();
    expect(document.querySelector('time[datetime="2026-12-14T15:00:00Z"]')).not.toBeNull();
    expect(
      screen.getByText("Excited to contribute to Acme Corp backend systems."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open résumé link" })).toHaveAttribute(
      "href",
      "https://example.test/resume.pdf",
    );

    await user.selectOptions(screen.getByLabelText("Status"), "Reviewed");
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Updated application status for cand@example.test to Reviewed.",
    );
  });

  it("denies Candidate access to employer applicants review page", async () => {
    window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, "cand-token");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse(
          {
            id: 9,
            email: "cand@example.test",
            role: "Candidate",
            created_at: "2026-12-14T10:00:00Z",
          },
          200,
        ),
      ),
    );

    render(
      <MemoryRouter
        initialEntries={["/employer/jobs/11/applicants"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "Insufficient permissions" }),
    ).toBeInTheDocument();
  });

  it("returns newly registered candidate to the originating job and restores search filters when returning to listings (M5-04)", async () => {
    window.sessionStorage.clear();

    const paginationJob = {
      id: 42,
      employer_id: 7,
      title: "Pagination Test 02",
      company: "Acme GmbH",
      location: "Berlin",
      work_mode: "Hybrid",
      employment_type: "Full-time",
      salary_range: "€70,000 - €90,000",
      description: "Full description for Pagination Test 02.",
      status: "Published",
      created_at: "2026-01-01T10:00:00Z",
      updated_at: "2026-01-01T10:00:00Z",
    };

    const requestedUrls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      requestedUrls.push(url);

      if (url.startsWith("/api/health")) {
        return jsonResponse(
          {
            status: "ok",
            service: "jobboard-backend",
            database: "available",
            timestamp: "2026-01-01T10:00:00Z",
          },
          200,
        );
      }

      if (url.startsWith("/api/jobs/42")) {
        return jsonResponse(paginationJob, 200);
      }

      if (url.startsWith("/api/jobs")) {
        return jsonResponse(
          {
            items: [paginationJob],
            page: 2,
            page_size: 10,
            total: 12,
          },
          200,
        );
      }

      if (url === "/api/auth/register" && init?.method === "POST") {
        return jsonResponse(
          {
            id: 99,
            email: "browser-candidate@example.test",
            role: "Candidate",
            created_at: "2026-01-01T10:05:00Z",
          },
          201,
        );
      }

      if (url === "/api/auth/login" && init?.method === "POST") {
        return jsonResponse(
          {
            access_token: "candidate-jwt-token",
            token_type: "bearer",
            expires_in: 3600,
            user: {
              id: 99,
              email: "browser-candidate@example.test",
              role: "Candidate",
              created_at: "2026-01-01T10:05:00Z",
            },
          },
          200,
        );
      }

      if (url === "/api/auth/me") {
        return jsonResponse(
          {
            id: 99,
            email: "browser-candidate@example.test",
            role: "Candidate",
            created_at: "2026-01-01T10:05:00Z",
          },
          200,
        );
      }

      if (url.startsWith("/api/applications")) {
        return jsonResponse([], 200);
      }

      return jsonResponse({ detail: `Unexpected request: ${url}` }, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(
      <MemoryRouter
        initialEntries={[
          "/?q=Pagination&location=Berlin&work_mode=Hybrid&employment_type=Full-time&page=2",
        ]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AppRoutes />
      </MemoryRouter>,
    );

    const jobLink = await screen.findByRole("link", { name: "Pagination Test 02" });
    expect(screen.getByText(/Page 2 of 2/i)).toBeInTheDocument();

    await user.click(jobLink);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Pagination Test 02" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "← Back to job listings" })).toHaveAttribute(
      "href",
      "/?q=Pagination&location=Berlin&work_mode=Hybrid&employment_type=Full-time&page=2",
    );

    await user.click(screen.getByRole("link", { name: "Log in to apply" }));
    expect(await screen.findByRole("heading", { level: 1, name: /Sign in/i })).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Create an account" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: /Create your JobBoard account/i }),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText("Email address"), "browser-candidate@example.test");
    await user.type(screen.getByLabelText("Password"), "StrongPass123!");
    await user.click(screen.getByRole("radio", { name: /Candidate/i }));
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(
      await screen.findByText(/Account created for browser-candidate@example\.test \(Candidate\)\./i),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText("Email address"), "browser-candidate@example.test");
    await user.type(screen.getByLabelText("Password"), "StrongPass123!");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    expect(
      await screen.findByRole("heading", { level: 1, name: "Pagination Test 02" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { level: 2, name: "Apply for Pagination Test 02" }),
    ).toBeInTheDocument();

    const backLink = screen.getByRole("link", { name: "← Back to job listings" });
    expect(backLink).toHaveAttribute(
      "href",
      "/?q=Pagination&location=Berlin&work_mode=Hybrid&employment_type=Full-time&page=2",
    );
    await user.click(backLink);

    expect(await screen.findByRole("link", { name: "Pagination Test 02" })).toBeInTheDocument();
    expect(screen.getByText(/Page 2 of 2/i)).toBeInTheDocument();
    expect(screen.getByDisplayValue("Pagination")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Berlin")).toBeInTheDocument();
    expect(screen.getByLabelText(/Work mode/i)).toHaveValue("Hybrid");
    expect(screen.getByLabelText(/Employment type/i)).toHaveValue("Full-time");

    const filteredPageRequests = requestedUrls.filter(
      (url) =>
        url.includes("q=Pagination") &&
        url.includes("location=Berlin") &&
        url.includes("work_mode=Hybrid") &&
        url.includes("employment_type=Full-time") &&
        url.includes("page=2"),
    );
    expect(filteredPageRequests.length).toBeGreaterThanOrEqual(2);

    window.sessionStorage.clear();
  });

  it("renders a navigable 404 view for unknown routes", () => {
    render(
      <MemoryRouter
        initialEntries={["/missing-page"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { level: 1, name: "Page not found" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Return to home" })).toHaveAttribute("href", "/");
  });
});
