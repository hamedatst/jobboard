import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../App";
import { StatusBadge } from "../components/ui/StatusBadge";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Frontend quality and accessibility requirements (UI-01 to UI-13)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("renders landmarks, skip link to #main-content, single h1, and dynamic document title across public pages", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse({ items: [], page: 1, page_size: 10, total: 0 })
    );

    const { unmount } = render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(await screen.findByRole("heading", { level: 1, name: "Browse Published Jobs" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(document.title).toBe("Published Jobs — JobBoard");

    const skipLink = screen.getByRole("link", { name: "Skip to main content" });
    expect(skipLink).toHaveAttribute("href", "#main-content");
    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Primary navigation" })).toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <AppRoutes />
      </MemoryRouter>
    );
    expect(screen.getByRole("heading", { level: 1, name: "Log in to JobBoard" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(document.title).toBe("Log In — JobBoard");
  });

  it("displays active filter summary chips when search filters are applied on /", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse({ items: [], page: 1, page_size: 10, total: 0 })
    );

    render(
      <MemoryRouter
        initialEntries={["/?q=Engineer&location=Ferrara&work_mode=Remote&employment_type=Full-time"]}
      >
        <AppRoutes />
      </MemoryRouter>
    );

    expect(await screen.findByText("No matching jobs found")).toBeInTheDocument();
    expect(screen.getByText("Keyword: Engineer")).toBeInTheDocument();
    expect(screen.getByText("Location: Ferrara")).toBeInTheDocument();
    expect(screen.getByText("Work mode: Remote")).toBeInTheDocument();
    expect(screen.getByText("Type: Full-time")).toBeInTheDocument();
  });

  it("communicates status via both icon and explicit text (never color alone — UI-07)", () => {
    const tones = ["success", "warning", "error", "neutral"] as const;
    for (const tone of tones) {
      const { container, unmount } = render(<StatusBadge tone={tone} label={`Status ${tone}`} />);
      expect(screen.getByText(`Status ${tone}`)).toBeInTheDocument();
      const icon = container.querySelector("svg");
      expect(icon).not.toBeNull();
      expect(icon).toHaveAttribute("aria-hidden", "true");
      unmount();
    }
  });

  it("exposes accessible labels for every interactive form control on /register and /employer/jobs/new", async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={["/register"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(screen.getByLabelText(/Email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Password/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show password" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Candidate/i })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Employer/i })).toBeInTheDocument();
    expect(document.title).toBe("Create an Account — JobBoard");
    unmount();

    window.localStorage.setItem("jobboard_access_token", "emp.jwt.token");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({
        id: 7,
        email: "emp@example.com",
        role: "Employer",
        created_at: "2026-12-15T08:00:00+00:00",
      })
    );

    render(
      <MemoryRouter initialEntries={["/employer/jobs/new"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(await screen.findByRole("heading", { level: 1, name: "Post a new job" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Job title/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Company name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Location/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Work mode/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Employment type/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Job description/i)).toBeInTheDocument();
    expect(document.title).toBe("Post a New Job — JobBoard");
  });
});
