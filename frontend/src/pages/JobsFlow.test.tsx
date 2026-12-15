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
  id: 101,
  employer_id: 7,
  title: "Senior Frontend Engineer",
  company_name: "Ferrara Cloud",
  description:
    "Build accessible React and TypeScript interfaces for our distributed engineering platform.",
  location: "Ferrara, Italy",
  work_mode: "Hybrid",
  employment_type: "Full-time",
  status: "Published",
  created_at: "2026-12-15T09:00:00+00:00",
  updated_at: "2026-12-15T09:00:00+00:00",
};

describe("M3 public job browsing, search, details, and employer management", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("loads published jobs, applies search/filters, and paginates", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        jsonResponse({
          items: [SAMPLE_JOB],
          page: 1,
          page_size: 10,
          total: 12,
        })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          items: [SAMPLE_JOB],
          page: 1,
          page_size: 10,
          total: 1,
        })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          items: [SAMPLE_JOB],
          page: 2,
          page_size: 10,
          total: 12,
        })
      );

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(await screen.findByText("Senior Frontend Engineer")).toBeInTheDocument();
    expect(screen.getByText("12 published jobs")).toBeInTheDocument();
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();

    // Apply search + filters
    await user.type(screen.getByLabelText("Keyword"), "Frontend");
    await user.type(screen.getByLabelText("Location"), "Ferrara");
    await user.selectOptions(screen.getByLabelText("Work mode"), "Hybrid");
    await user.selectOptions(screen.getByLabelText("Employment type"), "Full-time");
    await user.click(screen.getByRole("button", { name: "Search jobs" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/jobs?q=Frontend&location=Ferrara&work_mode=Hybrid&employment_type=Full-time&page=1&page_size=10",
        expect.objectContaining({ method: "GET" })
      );
    });

    // Clear filters -> triggers next fetch
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
  });

  it("displays full job details and shows Edit link only for the owning Employer", async () => {
    window.localStorage.setItem("jobboard_access_token", "emp.jwt.token");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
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
      if (url === "/api/jobs/101") {
        return Promise.resolve(jsonResponse(SAMPLE_JOB));
      }
      return Promise.resolve(jsonResponse({ detail: "Not found" }, 404));
    });

    render(
      <MemoryRouter initialEntries={["/jobs/101"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(
      await screen.findByRole("heading", { name: "Senior Frontend Engineer" })
    ).toBeInTheDocument();
    expect(screen.getByText(SAMPLE_JOB.description)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Edit job posting" })).toHaveAttribute(
      "href",
      "/employer/jobs/101/edit"
    );

    const jobDetailCall = fetchMock.mock.calls.find(([input]) => String(input) === "/api/jobs/101");
    expect(jobDetailCall).toBeDefined();
    const jobDetailHeaders = new Headers(jobDetailCall?.[1]?.headers);
    expect(jobDetailHeaders.get("Authorization")).toBe("Bearer emp.jwt.token");
  });

  it("renders a not-found state when a public request for a closed or missing job returns 404", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({ detail: "Job posting not found." }, 404)
    );

    render(
      <MemoryRouter initialEntries={["/jobs/999"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(
      await screen.findByRole("heading", { name: "Job posting not found" })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse published jobs" })).toHaveAttribute("href", "/");
  });

  it("lists employer jobs including Closed and allows closing a Published job", async () => {
    window.localStorage.setItem("jobboard_access_token", "emp.jwt.token");
    const closedJob: Job = { ...SAMPLE_JOB, id: 102, title: "Archived Role", status: "Closed" };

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
      if (url.startsWith("/api/employer/jobs")) {
        return Promise.resolve(
          jsonResponse({
            items: [SAMPLE_JOB, closedJob],
            page: 1,
            page_size: 10,
            total: 2,
          })
        );
      }
      if (url === "/api/jobs/101" && init?.method === "PATCH") {
        return Promise.resolve(jsonResponse({ ...SAMPLE_JOB, status: "Closed" }));
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/employer/jobs"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(await screen.findByText("Senior Frontend Engineer")).toBeInTheDocument();
    expect(screen.getByText("Archived Role")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Close job" }));

    expect(
      await screen.findByText(/has been closed and removed from public listings/i)
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/jobs/101",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ status: "Closed" }),
      })
    );
  });

  it("validates job creation client-side and submits valid jobs for Employers", async () => {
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
      if (url === "/api/jobs" && init?.method === "POST") {
        return Promise.resolve(jsonResponse(SAMPLE_JOB, 201));
      }
      if (url.startsWith("/api/employer/jobs")) {
        return Promise.resolve(
          jsonResponse({ items: [SAMPLE_JOB], page: 1, page_size: 10, total: 1 })
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/employer/jobs/new"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(await screen.findByRole("heading", { name: "Post a new job" })).toBeInTheDocument();

    // Submit short invalid fields first
    const titleInput = screen.getByLabelText(/Job title/i);
    await user.type(titleInput, "Hi");
    await user.type(screen.getByLabelText(/Job description/i), "Too short");
    await user.click(screen.getByRole("button", { name: "Publish job" }));

    expect(screen.getByText(/Title must be at least 3 characters/i)).toBeInTheDocument();
    expect(screen.getByText(/Description must be at least 30 characters/i)).toBeInTheDocument();
    expect(titleInput).toHaveFocus();
    expect(titleInput).toHaveAttribute("aria-invalid", "true");

    // Fill valid fields and submit
    await user.clear(screen.getByLabelText(/Job title/i));
    await user.type(screen.getByLabelText(/Job title/i), SAMPLE_JOB.title);
    await user.type(screen.getByLabelText(/Company name/i), SAMPLE_JOB.company_name);
    await user.type(screen.getByLabelText(/Location/i), SAMPLE_JOB.location);
    await user.selectOptions(screen.getByLabelText(/Work mode/i), "Hybrid");
    await user.selectOptions(screen.getByLabelText(/Employment type/i), "Full-time");
    await user.clear(screen.getByLabelText(/Job description/i));
    await user.type(screen.getByLabelText(/Job description/i), SAMPLE_JOB.description);

    await user.click(screen.getByRole("button", { name: "Publish job" }));

    expect(
      await screen.findByRole("heading", { name: "Employer Job Management" })
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/jobs",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("blocks Candidates from employer job routes and blocks non-owning Employers from editing", async () => {
    // 1. Candidate attempting to visit /employer/jobs
    window.localStorage.setItem("jobboard_access_token", "cand.jwt.token");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({
        id: 22,
        email: "cand@example.com",
        role: "Candidate",
        created_at: "2026-12-15T08:00:00+00:00",
      })
    );

    const { unmount } = render(
      <MemoryRouter initialEntries={["/employer/jobs"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(await screen.findByRole("heading", { name: "Access restricted" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Manage jobs" })).not.toBeInTheDocument();
    unmount();

    // 2. Different Employer attempting to edit job owned by employer_id=7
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
      if (url === "/api/jobs/101") {
        return Promise.resolve(jsonResponse(SAMPLE_JOB));
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    render(
      <MemoryRouter initialEntries={["/employer/jobs/101/edit"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(await screen.findByRole("heading", { name: "Access restricted" })).toBeInTheDocument();
    expect(
      screen.getByText(/You can only edit job postings created by your own employer account/i)
    ).toBeInTheDocument();
  });
});
