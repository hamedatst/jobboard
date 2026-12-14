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
      vi.fn().mockResolvedValue(
        jsonResponse(
          {
            status: "ok",
            service: "jobboard-backend",
            database: "available",
            timestamp: "2026-12-14T15:00:00Z",
          },
          200,
        ),
      ),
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
    expect(within(nav).getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
    expect(within(nav).getByRole("link", { name: "Register" })).toHaveAttribute(
      "href",
      "/register",
    );
  });

  it("shows degraded state on HTTP 503 and recovers cleanly on manual refresh", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(
          {
            status: "degraded",
            service: "jobboard-backend",
            database: "unavailable",
            timestamp: "2026-12-14T15:01:00Z",
          },
          503,
        ),
      )
      .mockResolvedValueOnce(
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
    expect(fetchMock).toHaveBeenCalledTimes(2);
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
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Unable to reach the backend API. Confirm the backend container is running.",
    );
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
