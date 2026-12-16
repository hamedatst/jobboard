import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SystemStatusCard } from "./SystemStatusCard";

describe("SystemStatusCard", () => {
  it("renders an accessible loading state and disables refresh while checking", () => {
    render(
      <SystemStatusCard
        state={{
          viewStatus: "loading",
          data: null,
          httpStatus: null,
          errorMessage: null,
        }}
        onRefresh={vi.fn()}
      />
    );

    expect(screen.getByText("Checking status")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Checking…" })).toBeDisabled();
  });

  it("renders operational status details and invokes refresh when clicked", async () => {
    const user = userEvent.setup();
    const onRefresh = vi.fn();

    render(
      <SystemStatusCard
        state={{
          viewStatus: "healthy",
          httpStatus: 200,
          errorMessage: null,
          data: {
            status: "ok",
            service: "JobBoard API",
            database: "connected",
            timestamp: "2026-12-14T20:50:00+00:00",
          },
        }}
        onRefresh={onRefresh}
      />
    );

    expect(screen.getByText("Operational")).toBeInTheDocument();
    expect(screen.getByText("JobBoard API")).toBeInTheDocument();
    expect(screen.getByText("Connected")).toBeInTheDocument();
    expect(screen.getByText("200 OK")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Refresh status" }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("renders degraded database status with an alert landmark", () => {
    render(
      <SystemStatusCard
        state={{
          viewStatus: "degraded",
          httpStatus: 503,
          errorMessage:
            "The API is reachable, but the PostgreSQL database is currently unavailable.",
          data: {
            status: "degraded",
            service: "JobBoard API",
            database: "unavailable",
            timestamp: "2026-12-14T20:50:00+00:00",
          },
        }}
        onRefresh={vi.fn()}
      />
    );

    expect(screen.getByText("Database unavailable")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The API is reachable, but the PostgreSQL database is currently unavailable."
    );
    expect(screen.getByText("503 Service Unavailable")).toBeInTheDocument();
  });

  it("renders unreachable backend error state clearly", () => {
    render(
      <SystemStatusCard
        state={{
          viewStatus: "unreachable",
          httpStatus: null,
          errorMessage:
            "Unable to reach the JobBoard backend API. Verify that the backend service is running and try again.",
          data: null,
        }}
        onRefresh={vi.fn()}
      />
    );

    expect(screen.getByText("Backend unreachable")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Unable to reach the JobBoard backend API."
    );
  });
});
