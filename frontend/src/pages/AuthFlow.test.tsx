import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../App";
import { ProtectedRoute } from "../components/auth/ProtectedRoute";
import { AuthProvider } from "../context/AuthContext";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Account registration, login, session, and logout flows", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("validates registration inputs client-side before sending requests", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/register"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    const emailInput = screen.getByLabelText(/Email address/i);
    const passwordInput = screen.getByLabelText(/^Password/i);
    await user.type(emailInput, "invalid-email");
    await user.type(passwordInput, "short");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(screen.getByText(/Enter a valid email address/i)).toBeInTheDocument();
    expect(screen.getByText(/Password must be at least 8 characters long/i)).toBeInTheDocument();
    expect(emailInput).toHaveFocus();
    expect(emailInput).toHaveAttribute("aria-invalid", "true");
    expect(emailInput).toHaveAttribute("aria-describedby", "register-email-error");
    expect(passwordInput).toHaveAttribute("aria-invalid", "true");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("registers an Employer account and redirects to login with success feedback", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse(
        {
          id: 5,
          email: "hr@acme.example",
          role: "Employer",
          created_at: "2026-12-15T10:00:00+00:00",
        },
        201
      )
    );
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/register"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/Email address/i), "hr@acme.example");
    await user.type(screen.getByLabelText(/^Password/i), "EmployerPass123!");
    await user.click(screen.getByRole("radio", { name: /Employer/i }));
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("heading", { name: "Log in to JobBoard" })).toBeInTheDocument();
    expect(screen.getByText(/Account created for hr@acme.example/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Email address/i)).toHaveValue("hr@acme.example");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("displays an accessible error alert when registration hits a duplicate email (409)", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({ detail: "An account with this email address already exists." }, 409)
    );
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/register"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/Email address/i), "dup@example.com");
    await user.type(screen.getByLabelText(/^Password/i), "ValidPass123!");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "An account with this email address already exists."
    );
  });

  it("logs in, stores the access token, renders /account, and clears session on logout", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse(
        {
          access_token: "header.payload.signature",
          token_type: "bearer",
          expires_in: 3600,
          user: {
            id: 12,
            email: "candidate@example.com",
            role: "Candidate",
            created_at: "2026-12-15T10:00:00+00:00",
          },
        },
        200
      )
    );
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/Email address/i), "candidate@example.com");
    await user.type(screen.getByLabelText(/^Password/i), "ValidPass123!");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByRole("heading", { name: "My Account" })).toBeInTheDocument();
    expect(window.localStorage.getItem("jobboard_access_token")).toBe(
      "header.payload.signature"
    );
    expect(screen.getByRole("link", { name: "Account" })).toBeInTheDocument();

    const logoutButtons = screen.getAllByRole("button", { name: "Log out" });
    await user.click(logoutButtons[0]);

    expect(await screen.findByRole("heading", { name: "Log in to JobBoard" })).toBeInTheDocument();
    expect(window.localStorage.getItem("jobboard_access_token")).toBeNull();
    expect(screen.queryByRole("link", { name: "Account" })).not.toBeInTheDocument();
  });

  it("shows an error alert on invalid login credentials (401)", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({ detail: "Invalid email or password." }, 401)
    );
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/Email address/i), "user@example.com");
    await user.type(screen.getByLabelText(/^Password/i), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid email or password.");
    expect(window.localStorage.getItem("jobboard_access_token")).toBeNull();
  });

  it("redirects unauthenticated access to /account to /login", async () => {
    render(
      <MemoryRouter initialEntries={["/account"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(await screen.findByRole("heading", { name: "Log in to JobBoard" })).toBeInTheDocument();
    expect(screen.getByText(/Please log in to access that page/i)).toBeInTheDocument();
  });

  it("hydrates an existing session via GET /api/auth/me and clears expired tokens", async () => {
    window.localStorage.setItem("jobboard_access_token", "valid.jwt.token");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse(
        {
          id: 9,
          email: "saved@example.com",
          role: "Employer",
          created_at: "2026-12-15T10:00:00+00:00",
        },
        200
      )
    );

    const { unmount } = render(
      <MemoryRouter initialEntries={["/account"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(await screen.findByRole("heading", { name: "My Account" })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/me",
      expect.objectContaining({
        method: "GET",
      })
    );
    unmount();

    // Now simulate an expired token returning 401 from /api/auth/me.
    window.localStorage.setItem("jobboard_access_token", "expired.jwt.token");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({ detail: "Invalid or expired authentication credentials." }, 401)
    );

    render(
      <MemoryRouter initialEntries={["/account"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Log in to JobBoard" })).toBeInTheDocument();
    });
    expect(window.localStorage.getItem("jobboard_access_token")).toBeNull();
  });

  it("shows an access-restricted state when a Candidate visits an Employer-only route", async () => {
    window.localStorage.setItem("jobboard_access_token", "candidate.jwt.token");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse(
        {
          id: 14,
          email: "cand@example.com",
          role: "Candidate",
          created_at: "2026-12-15T10:00:00+00:00",
        },
        200
      )
    );

    render(
      <MemoryRouter initialEntries={["/employer-area"]}>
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
      </MemoryRouter>
    );

    expect(await screen.findByRole("heading", { name: "Access restricted" })).toBeInTheDocument();
    expect(screen.queryByText("Employer secret area")).not.toBeInTheDocument();
  });

  it("toggles password visibility via the accessible Show/Hide password control", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/login"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    const passwordInput = screen.getByLabelText(/^Password/i);
    const toggleButton = screen.getByRole("button", { name: "Show password" });
    expect(passwordInput).toHaveAttribute("type", "password");
    expect(toggleButton).toHaveAttribute("aria-pressed", "false");

    await user.click(toggleButton);
    expect(passwordInput).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });
});
