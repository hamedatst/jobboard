import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchJobApplications,
  fetchMyApplications,
  submitApplication,
  updateApplicationStatus,
} from "./applications";

describe("applications API client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("submits application with bearer token and parses 201 response", async () => {
    const appPayload = {
      id: 1,
      job_id: 7,
      candidate_id: 3,
      cover_letter: "Strong background in React, TypeScript, and FastAPI systems.",
      resume_url: "https://example.test/resume.pdf",
      status: "Submitted",
      created_at: "2026-12-14T16:00:00Z",
      updated_at: "2026-12-14T16:00:00Z",
    };

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(appPayload), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await submitApplication("cand-token", 7, {
      cover_letter: appPayload.cover_letter,
      resume_url: appPayload.resume_url,
    });

    expect(result).toEqual(appPayload);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/jobs/7/applications",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ Authorization: "Bearer cand-token" }),
      }),
    );
  });

  it("fetches candidate applications, job applicants, and updates status", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ items: [], page: 1, page_size: 10, total: 0 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ items: [], page: 2, page_size: 10, total: 0 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 9, status: "Reviewed" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await fetchMyApplications("cand-token", 1, 10);
    await fetchJobApplications("emp-token", 5, 2, 10);
    const updated = await updateApplicationStatus("emp-token", 9, "Reviewed");

    expect(updated.status).toBe("Reviewed");
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/me/applications?page=1&page_size=10",
      expect.anything(),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/jobs/5/applications?page=2&page_size=10",
      expect.anything(),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      "/api/applications/9/status",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ status: "Reviewed" }),
      }),
    );
  });
});
