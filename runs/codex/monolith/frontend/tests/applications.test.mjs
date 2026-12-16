import assert from "node:assert/strict";
import test from "node:test";
import { pageFor } from "../src/accounts/session.ts";
import { ApiError } from "../src/api.ts";
import {
  getApplicants,
  getApplications,
  submitApplication,
  updateStatus,
} from "../src/applications/api.ts";
import { validateSubmission, validResume } from "../src/applications/model.ts";

const { signal } = new AbortController();
const fields = { cover_letter: "I develop and test applications.", resume_url: null };
const entry = {
  ...fields,
  id: 8,
  job_id: 7,
  candidate_id: 3,
  status: "Submitted",
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:00:00Z",
};
const mine = "/me/applications?page=2";
const applicants = "/jobs/7/applications";
const page = { page: 2, page_size: 10, total: 11, items: [{ ...entry, job_title: "Engineer" }] };
const employerPage = {
  page: 1,
  page_size: 10,
  total: 1,
  job_title: "Engineer",
  items: [
    { ...entry, candidate_email: "candidate@example.test", resume_url: "https://example.test/cv" },
  ],
};

test("application routes require the appropriate authenticated role", () => {
  for (const [state, tracking, review] of [
    [{ kind: "guest" }, "login", "login"],
    [{ kind: "checking" }, "account", "account"],
    [{ kind: "offline" }, "account", "account"],
    [{ kind: "signedIn", user: { role: "Candidate" } }, "applications", "forbidden"],
    [{ kind: "signedIn", user: { role: "Employer" } }, "forbidden", "applicants"],
  ]) {
    assert.equal(pageFor("#/me/applications", state), tracking);
    assert.equal(pageFor("#/employer/jobs/7/applications", state), review);
  }
});

test("cover letter validation measures trimmed Unicode characters", () => {
  for (const length of [20, 1000])
    assert.deepEqual(validateSubmission({ ...fields, cover_letter: "😀".repeat(length) }), {});
  for (const cover_letter of [
    " ",
    "x".repeat(19) + "   ",
    "x".repeat(1001),
    fields.cover_letter + "\0",
  ])
    assert.ok(validateSubmission({ ...fields, cover_letter }).cover_letter);
});

test("résumé links must be absolute HTTP or HTTPS URLs", () => {
  for (const link of ["HTTP://example.test", "https://example.test:443/a%20cv?query=1#bio"])
    assert.equal(validResume(link), true);
  for (const resume_url of [
    "",
    "ftp://e.test",
    "data:text/html,test",
    "javascript:alert(1)",
    "http:///a",
    "//example.test",
    "https://",
    "https://a b",
    "https://.",
    "https://bad..test",
    "https://example.test/a<b>",
    "https://host:99999",
    "https://host/\\path",
    "https://host/%2",
    "file:///test",
    "/cv.pdf",
  ])
    assert.ok(validateSubmission({ ...fields, resume_url }).resume_url);
});

test("submission, tracking, applicant review and status changes use private API contracts", async (t) => {
  const changed = { ...entry, status: "Reviewed" };
  const replies = [entry, page, employerPage, changed];
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json(replies.shift()));
  assert.deepEqual(await submitApplication(7, fields, "candidate", signal), entry);
  assert.deepEqual(await getApplications(mine, signal, "candidate"), page);
  assert.deepEqual(await getApplicants(applicants, signal, "owner"), employerPage);
  assert.deepEqual(await updateStatus(8, "Reviewed", "owner", signal), changed);
  assert.deepEqual(
    fetch.mock.calls.map(({ arguments: [url, options] }) => {
      assert.equal(options.cache, "no-store");
      return [
        url,
        options.method ?? "GET",
        options.headers.get("Authorization"),
        options.body ? JSON.parse(options.body) : null,
      ];
    }),
    [
      ["/api/jobs/7/applications", "POST", "Bearer candidate", fields],
      ["/api/me/applications?page=2", "GET", "Bearer candidate", null],
      ["/api/jobs/7/applications", "GET", "Bearer owner", null],
      ["/api/applications/8/status", "PATCH", "Bearer owner", { status: "Reviewed" }],
    ],
  );
});

test("duplicate and closed conflicts remain distinguishable without exposing server errors", async (t) => {
  const replies = [
    [409, "already_applied"],
    [409, "job_closed"],
    [409, "private"],
    [401, "private"],
    [403, "private"],
    [503, "private"],
  ];
  const expected = [...replies];
  t.mock.method(globalThis, "fetch", async () => {
    const [status, detail] = replies.shift();
    return Response.json({ detail }, { status });
  });
  for (const [status, detail] of expected)
    await assert.rejects(
      submitApplication(7, fields, "candidate", signal),
      (error) =>
        error instanceof ApiError &&
        error.status === status &&
        !error.message.includes("private") &&
        error.conflict === (detail === "private" ? undefined : detail),
    );
});

test("unsafe résumé links, wrong resource shapes and inconsistent save results are rejected", async (t) => {
  const replies = [
    { ...employerPage, items: [{ ...employerPage.items[0], resume_url: "javascript:alert(1)" }] },
    { ...page, items: [entry] },
    { ...page, page_size: 0 },
    { ...page, items: [{ ...page.items[0], status: "Unknown" }] },
    { ...entry, job_id: 42 },
    entry,
  ];
  t.mock.method(globalThis, "fetch", async () => Response.json(replies.shift()));
  await assert.rejects(getApplicants(applicants, signal, "owner"), ApiError);
  for (let i = 0; i < 3; i++)
    await assert.rejects(getApplications(mine, signal, "candidate"), ApiError);
  await assert.rejects(submitApplication(7, fields, "candidate", signal), ApiError);
  await assert.rejects(updateStatus(8, "Reviewed", "owner", signal), ApiError);
});
