import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { App } from "../App";
import { ProtectedRoute } from "../components/auth/ProtectedRoute";
import { AuthProvider } from "../context/AuthContext";

function createJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("M2 accounts and access workflows", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("validates registration inputs and registers a Candidate before redirecting to login", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      createJsonResponse(
        {
          id: 10,
          email: "candidate@example.test",
          role: "Candidate",
          created_at: "2026-12-26T12:00:00+00:00",
        },
        201,
      ),
    );

    render(
      <MemoryRouter initialEntries={["/register"]}>
        <App />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: /create account/i }));
    const emailInput = screen.getByLabelText(/email address/i);
    const passwordInput = screen.getByLabelText(/^password$/i);
    expect(emailInput).toHaveFocus();
    expect(emailInput).toHaveAttribute("aria-invalid", "true");
    expect(passwordInput).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(/enter a valid email address/i)).toBeInTheDocument();
    expect(
      screen.getByText(/password must be at least 8 characters long/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/select whether you are registering/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    await user.type(emailInput, "candidate@example.test");
    await user.click(screen.getByRole("button", { name: /create account/i }));
    expect(passwordInput).toHaveFocus();

    await user.type(passwordInput, "strong-pass-123");
    await user.click(screen.getByRole("radio", { name: /candidate/i }));
    await user.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /log in to jobboard/i })).toBeInTheDocument();
    });
    expect(screen.getByText(/account created/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toHaveValue("candidate@example.test");
  });

  it("shows a duplicate email error alert when registration returns 409", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      createJsonResponse(
        { detail: "An account with this email address already exists.", code: "conflict" },
        409,
      ),
    );

    render(
      <MemoryRouter initialEntries={["/register"]}>
        <App />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/email address/i), "dup@example.com");
    await user.type(screen.getByLabelText(/^password$/i), "strong-pass-123");
    await user.click(screen.getByRole("radio", { name: /employer/i }));
    await user.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        /an account with this email address already exists/i,
      );
    });
  });

  it("logs in, loads current user via /api/auth/me, and clears session on logout", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        createJsonResponse(
          {
            access_token: "signed-jwt-token",
            token_type: "bearer",
            user: {
              id: 7,
              email: "employer@example.com",
              role: "Employer",
              created_at: "2026-12-26T12:00:00+00:00",
            },
          },
          200,
        ),
      )
      .mockResolvedValueOnce(
        createJsonResponse(
          {
            id: 7,
            email: "employer@example.com",
            role: "Employer",
            created_at: "2026-12-26T12:00:00+00:00",
          },
          200,
        ),
      );

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <App />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/email address/i), "employer@example.com");
    await user.type(screen.getByLabelText(/^password$/i), "employer-pass-123");
    await user.click(screen.getByRole("button", { name: /^log in$/i }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /account overview/i })).toBeInTheDocument();
    });

    expect(window.localStorage.getItem("jobboard_access_token")).toBe("signed-jwt-token");
    expect(screen.getByText("Employer account")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/auth/me",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({
          Authorization: "Bearer signed-jwt-token",
        }),
      }),
    );

    const logoutButtons = screen.getAllByRole("button", { name: /log out/i });
    const accountLogout = logoutButtons[logoutButtons.length - 1];
    expect(accountLogout).toBeDefined();
    if (accountLogout) {
      await user.click(accountLogout);
    }

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /log in to jobboard/i })).toBeInTheDocument();
    });
    expect(window.localStorage.getItem("jobboard_access_token")).toBeNull();
    expect(screen.getByText(/signed out/i)).toBeInTheDocument();
  });

  it("redirects unauthenticated access on protected routes to /login", async () => {
    render(
      <MemoryRouter initialEntries={["/account"]}>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /log in to jobboard/i })).toBeInTheDocument();
    });
    expect(screen.getByText(/sign in required/i)).toBeInTheDocument();
  });

  it("shows an access-restricted alert when a Candidate accesses an Employer-only route", async () => {
    window.localStorage.setItem("jobboard_access_token", "candidate-token");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      createJsonResponse(
        {
          id: 3,
          email: "cand@example.com",
          role: "Candidate",
          created_at: "2026-12-26T12:00:00+00:00",
        },
        200,
      ),
    );

    render(
      <MemoryRouter initialEntries={["/employer-area"]}>
        <AuthProvider>
          <Routes>
            <Route
              path="/employer-area"
              element={
                <ProtectedRoute allowedRoles={["Employer"]}>
                  <div>Employer dashboard</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /access restricted/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      /candidate account does not have permission/i,
    );
  });
});
