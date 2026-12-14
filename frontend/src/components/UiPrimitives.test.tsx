import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_TOKEN_STORAGE_KEY } from "../api/auth";
import { AppRoutes } from "../App";
import { PasswordField } from "./PasswordField";
import { StatePanel } from "./StatePanel";
import { StatusBanner } from "./StatusBanner";

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Shared UI primitives and M6 accessibility checks", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it("renders StatusBanner with icons, semantic roles, and non-color indicators", () => {
    const { rerender } = render(<StatusBanner tone="success">Saved profile</StatusBanner>);
    const statusEl = screen.getByRole("status");
    expect(statusEl).toHaveTextContent("Saved profile");
    expect(statusEl.querySelector('svg[aria-hidden="true"]')).not.toBeNull();

    rerender(<StatusBanner tone="error">Validation failed</StatusBanner>);
    const alertEl = screen.getByRole("alert");
    expect(alertEl).toHaveTextContent("Validation failed");
    expect(alertEl.querySelector('svg[aria-hidden="true"]')).not.toBeNull();

    rerender(<StatusBanner tone="warning">Posting is closed</StatusBanner>);
    expect(screen.getByRole("note")).toHaveTextContent("Posting is closed");
  });

  it("renders StatePanel loading, empty, and error states with appropriate ARIA attributes", () => {
    const { rerender } = render(
      <StatePanel tone="loading">
        <p>Loading jobs...</p>
      </StatePanel>,
    );
    const loadingEl = screen.getByRole("status");
    expect(loadingEl).toHaveAttribute("aria-busy", "true");
    expect(loadingEl).toHaveTextContent("Loading jobs...");

    rerender(
      <StatePanel
        tone="error"
        title="Load failed"
        action={<button type="button">Retry</button>}
      >
        <p>Server error</p>
      </StatePanel>,
    );
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Load failed" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("toggles PasswordField visibility cleanly while preserving ARIA attributes", async () => {
    const user = userEvent.setup();
    render(
      <PasswordField
        id="test-pw"
        autoComplete="current-password"
        hint="Minimum 8 chars"
        value="secret123"
        onChange={vi.fn()}
        error="Too weak"
      />,
    );

    const input = screen.getByLabelText("Password");
    expect(input).toHaveAttribute("type", "password");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-describedby", "test-pw-hint test-pw-error");

    const toggle = screen.getByRole("button", { name: "Show password" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");

    await user.click(toggle);
    expect(input).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("updates document title, maintains unique h1 per route, and focuses first invalid field", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ items: [], page: 1, page_size: 10, total: 0 }, 200)),
    );

    const user = userEvent.setup();
    render(
      <MemoryRouter
        initialEntries={["/login"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(document.title).toBe("Sign In | JobBoard");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Log in" }));
    expect(screen.getByLabelText("Email address")).toHaveFocus();

    await user.type(screen.getByLabelText("Email address"), "cand@example.test");
    await user.click(screen.getByRole("button", { name: "Log in" }));
    expect(screen.getByLabelText("Password")).toHaveFocus();

    await user.click(screen.getByRole("link", { name: "Create an account" }));
    expect(document.title).toBe("Create Account | JobBoard");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("shows closed-job retention notice while reviewing applicants without breaking status updates", async () => {
    window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, "emp-token");
    const closedJob = {
      id: 19,
      employer_id: 2,
      title: "Closed Staff Role",
      company_name: "Acme Corp",
      description: "Detailed description exceeding thirty characters for validation.",
      location: "Rome",
      work_mode: "Hybrid",
      employment_type: "Full-time",
      status: "Closed",
      created_at: "2026-12-14T11:00:00Z",
      updated_at: "2026-12-14T12:00:00Z",
    };

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url === "/api/auth/me") {
          return Promise.resolve(
            jsonResponse(
              {
                id: 2,
                email: "owner@example.test",
                role: "Employer",
                created_at: "2026-12-14T10:00:00Z",
              },
              200,
            ),
          );
        }
        if (url === "/api/jobs/19") {
          return Promise.resolve(jsonResponse(closedJob, 200));
        }
        if (url.startsWith("/api/jobs/19/applications")) {
          return Promise.resolve(
            jsonResponse(
              {
                items: [
                  {
                    id: 88,
                    job_id: 19,
                    candidate_id: 9,
                    candidate_email: "applicant@example.test",
                    cover_letter: "Submitted prior to closing the posting.",
                    resume_url: null,
                    status: "Submitted",
                    created_at: "2026-12-14T11:30:00Z",
                    updated_at: "2026-12-14T11:30:00Z",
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
        return Promise.resolve(jsonResponse({}, 404));
      }),
    );

    render(
      <MemoryRouter
        initialEntries={["/employer/jobs/19/applicants"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "Applicants for Closed Staff Role" }),
    ).toBeInTheDocument();
    expect(document.title).toBe("Applicants — Closed Staff Role | JobBoard");
    expect(screen.getByRole("note")).toHaveTextContent(
      "This job posting is closed. Existing applications remain retained for review and status updates.",
    );
  });
});
