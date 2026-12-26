import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../App";

function createJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("JobBoard M1 startup shell", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders accessible landmarks and displays healthy backend/database status", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(createJsonResponse({ status: "ok", database: "ok" }, 200));

    render(
      <MemoryRouter initialEntries={["/"]}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: /primary navigation/i })).toBeInTheDocument();
    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /skip to main content/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      /connect employers and job seekers/i,
    );

    await waitFor(() => {
      expect(screen.getByText("Operational")).toBeInTheDocument();
    });

    expect(screen.getByText("Backend API")).toBeInTheDocument();
    expect(screen.getByText("PostgreSQL Database")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/health",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("displays a clear error alert when the database is unavailable and recovers on refresh", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        createJsonResponse({ status: "unhealthy", database: "unavailable" }, 503),
      )
      .mockResolvedValueOnce(createJsonResponse({ status: "ok", database: "ok" }, 200));

    render(
      <MemoryRouter initialEntries={["/"]}>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/postgresql database is currently unavailable/i);
    });
    expect(screen.getByText("Service unavailable")).toBeInTheDocument();

    const refreshButton = screen.getByRole("button", {
      name: /refresh backend and database health status/i,
    });
    await user.click(refreshButton);

    await waitFor(() => {
      expect(screen.getByText("Operational")).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
