import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "./App";

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("JobBoard M1 App", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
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
            timestamp: "2026-12-13T18:30:00Z",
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
    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "JobBoard Recruitment Platform" }),
    ).toBeInTheDocument();

    expect(await screen.findByText("Operational")).toBeInTheDocument();
    expect(screen.getAllByText("Available")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Refresh status" })).toBeEnabled();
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
            timestamp: "2026-12-13T18:31:00Z",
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
            timestamp: "2026-12-13T18:32:00Z",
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
