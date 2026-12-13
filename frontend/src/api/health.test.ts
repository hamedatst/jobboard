import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "./client";
import { fetchHealth } from "./health";

describe("fetchHealth", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns parsed payload for HTTP 200 healthy response", async () => {
    const payload = {
      status: "ok",
      service: "jobboard-backend",
      database: "available",
      timestamp: "2026-12-13T18:30:00Z",
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    const outcome = await fetchHealth();
    expect(outcome.httpStatus).toBe(200);
    expect(outcome.payload).toEqual(payload);
  });

  it("returns parsed degraded payload for HTTP 503 response", async () => {
    const payload = {
      status: "degraded",
      service: "jobboard-backend",
      database: "unavailable",
      timestamp: "2026-12-13T18:31:00Z",
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(payload), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    const outcome = await fetchHealth();
    expect(outcome.httpStatus).toBe(503);
    expect(outcome.payload).toEqual(payload);
  });

  it("throws ApiClientError on unexpected non-JSON error status", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("<html>502 Bad Gateway</html>", {
          status: 502,
          headers: { "Content-Type": "text/html" },
        }),
      ),
    );

    await expect(fetchHealth()).rejects.toThrowError(ApiClientError);
  });

  it("throws ApiClientError when network fetch rejects", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    await expect(fetchHealth()).rejects.toThrowError(
      "Unable to reach the backend API. Confirm the backend container is running.",
    );
  });
});
