import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchCurrentUser, loginUser, registerUser } from "./auth";
import { ApiClientError, extractErrorMessage } from "./client";

describe("auth API client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("registers a new user and returns public user payload", async () => {
    const userPayload = {
      id: 1,
      email: "alice@example.com",
      role: "Candidate",
      created_at: "2026-12-14T10:00:00Z",
    };

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(userPayload), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await registerUser({
      email: "alice@example.com",
      password: "Password123",
      role: "Candidate",
    });

    expect(result).toEqual(userPayload);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/register",
      expect.objectContaining({
        method: "POST",
      }),
    );
  });

  it("surfaces 409 conflict error detail cleanly on duplicate registration", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ detail: "An account with this email already exists." }), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    await expect(
      registerUser({
        email: "alice@example.com",
        password: "Password123",
        role: "Candidate",
      }),
    ).rejects.toMatchObject({
      name: "ApiClientError",
      statusCode: 409,
      message: "An account with this email already exists.",
    });
  });

  it("logs in and fetches current user with bearer header", async () => {
    const tokenPayload = {
      access_token: "header.payload.signature",
      token_type: "bearer",
      expires_in: 3600,
      user: {
        id: 2,
        email: "employer@acme.com",
        role: "Employer",
        created_at: "2026-12-14T10:05:00Z",
      },
    };

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify(tokenPayload), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(tokenPayload.user), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const loginResult = await loginUser({
      email: "employer@acme.com",
      password: "Password123",
    });
    expect(loginResult.access_token).toBe("header.payload.signature");

    const meResult = await fetchCurrentUser(loginResult.access_token);
    expect(meResult).toEqual(tokenPayload.user);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/auth/me",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({
          Authorization: "Bearer header.payload.signature",
        }),
      }),
    );
  });

  it("extracts readable validation messages without throwing on malformed payloads", () => {
    expect(
      extractErrorMessage(
        {
          detail: [
            { msg: "String should have at least 8 characters" },
            { msg: "Value error, Invalid role" },
          ],
        },
        422,
      ),
    ).toBe("String should have at least 8 characters Value error, Invalid role");

    expect(extractErrorMessage(null, 500)).toBe(
      "The server is temporarily unavailable. Please try again shortly.",
    );
    expect(new ApiClientError("Denied", 403).statusCode).toBe(403);
  });
});
