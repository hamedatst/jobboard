import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createJob,
  fetchEmployerJobs,
  fetchJobDetails,
  searchPublicJobs,
  updateJob,
} from "./jobs";

describe("jobs API client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("serializes non-empty search filters and pagination query parameters", async () => {
    const payload = {
      items: [],
      page: 2,
      page_size: 10,
      total: 0,
    };

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await searchPublicJobs({
      q: "  python ",
      location: "",
      work_mode: "Remote",
      employment_type: "",
      page: 2,
      page_size: 10,
    });

    expect(result).toEqual(payload);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/jobs?q=python&work_mode=Remote&page=2&page_size=10",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("fetches job details and surfaces 404 ApiClientError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ detail: "Job posting not found." }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    await expect(fetchJobDetails(999)).rejects.toMatchObject({
      name: "ApiClientError",
      statusCode: 404,
      message: "Job posting not found.",
    });
  });

  it("sends optional bearer token when fetching job details for authenticated users", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: 5, status: "Closed" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await fetchJobDetails(5, undefined, "emp-token");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/jobs/5",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({ Authorization: "Bearer emp-token" }),
      }),
    );
  });

  it("sends bearer token on employer job listing, creation, and updates", async () => {
    const job = {
      id: 4,
      employer_id: 2,
      title: "Backend Engineer",
      company_name: "Acme",
      description: "Build scalable FastAPI and PostgreSQL services for recruitment.",
      location: "Remote",
      work_mode: "Remote",
      employment_type: "Full-time",
      status: "Published",
      created_at: "2026-12-14T15:00:00Z",
      updated_at: "2026-12-14T15:00:00Z",
    };

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ items: [job], page: 1, page_size: 10, total: 1 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(job), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ...job, status: "Closed" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const listRes = await fetchEmployerJobs("tok-123", 1, 10);
    expect(listRes.total).toBe(1);

    const created = await createJob("tok-123", {
      title: job.title,
      company_name: job.company_name,
      description: job.description,
      location: job.location,
      work_mode: "Remote",
      employment_type: "Full-time",
    });
    expect(created.id).toBe(4);

    const closed = await updateJob("tok-123", 4, { status: "Closed" });
    expect(closed.status).toBe("Closed");

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/employer/jobs?page=1&page_size=10",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer tok-123" }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/jobs",
      expect.objectContaining({ method: "POST" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      "/api/jobs/4",
      expect.objectContaining({ method: "PATCH" }),
    );
  });
});
