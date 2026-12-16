import assert from "node:assert/strict";
import test from "node:test";
import { getJob, getJobs, JobError, saveJob } from "../src/jobs/api.ts";
import {
  accountLinks,
  pageLink,
  pageNumber,
  searchParams,
  validateJob,
} from "../src/jobs/model.ts";
import { pageFor } from "../src/accounts/session.ts";

const fields = {
  title: "Research assistant",
  location: "Ferrara",
  company_name: "University",
  work_mode: "Hybrid",
  employment_type: "Part-time",
  description: "Work with the research team on new projects.",
};
const job = {
  ...fields,
  id: 8,
  employer_id: 9,
  status: "Published",
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
};
const { signal } = new AbortController();

test("search and detail links preserve all filters and reset pagination", () => {
  const input = new URLSearchParams(
    "q=%20R%26D%20&location=New+York&work_mode=Remote&employment_type=Full-time&page=4",
  );
  const filters = searchParams(input);
  assert.equal(pageNumber(input), 4);
  assert.equal(pageNumber(new URLSearchParams("page=-1")), 1);
  const suffix = "?q=R%26D&location=New+York&work_mode=Remote&employment_type=Full-time";
  assert.equal(pageLink("#/jobs", filters, 1), "#/jobs" + suffix);
  assert.equal(pageLink("#/jobs/8", filters, 4), "#/jobs/8" + suffix + "&page=4");
  assert.equal(pageLink("#/jobs", searchParams(new URLSearchParams("q=+")), 1), "#/jobs");
});

test("the dashboard requires an authenticated employer, public details are available to all", () => {
  for (const [state, expected] of [
    [{ kind: "guest" }, "login"],
    [{ kind: "checking" }, "account"],
    [{ kind: "signedIn", user: { role: "Candidate" } }, "forbidden"],
    [{ kind: "signedIn", user: { role: "Employer" } }, "employer"],
  ]) {
    assert.equal(pageFor("#/employer/jobs", state), expected);
    assert.equal(pageFor("#/jobs/8", state), "detail");
    assert.equal(pageFor("#/jobs", state), "jobs");
  }
});

test("job validation counts Unicode characters, trims blanks and validates the options", () => {
  assert.deepEqual(validateJob(fields), {});
  assert.deepEqual(validateJob({ ...fields, title: "😀".repeat(120) }), {});
  for (const [name, value] of Object.entries({
    title: " xx ",
    location: "x",
    company_name: "x".repeat(101),
    description: "x".repeat(5001),
    work_mode: "Home",
    employment_type: "",
  }))
    assert.ok(validateJob({ ...fields, [name]: value })[name]);
  assert.ok(validateJob({ ...fields, description: "x".repeat(29) }).description);
});

test("published detail, employer pagination, creation, partial edit and closure use the API contract", async (t) => {
  const page = { items: [job], page: 1, page_size: 10, total: 1 };
  const replies = [job, page, job, { ...job, title: "New title" }, { ...job, status: "Closed" }];
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json(replies.shift()));
  assert.deepEqual(await getJob("/jobs/8", signal), job);
  assert.deepEqual(await getJobs("/employer/jobs", signal, "token"), page);
  await saveJob("token", signal, fields);
  await saveJob("token", signal, { title: "New title" }, 8);
  assert.equal((await saveJob("token", signal, { status: "Closed" }, 8)).status, "Closed");
  const calls = fetch.mock.calls.map((call) => call.arguments);
  assert.deepEqual(
    calls.map(([url, options]) => [url, options.method ?? "GET"]),
    [
      ["/api/jobs/8", "GET"],
      ["/api/employer/jobs", "GET"],
      ["/api/jobs", "POST"],
      ["/api/jobs/8", "PATCH"],
      ["/api/jobs/8", "PATCH"],
    ],
  );
  assert.equal(calls[0][1].headers.has("Authorization"), false);
  for (const [, options] of calls.slice(1))
    assert.equal(options.headers.get("Authorization"), "Bearer token");
  assert.deepEqual(JSON.parse(calls[4][1].body), { status: "Closed" });
});

test("job API failures hide internal details and preserve status", async (t) => {
  const replies = [401, 403, 404, 422, 503].map((status) =>
    Response.json({ detail: "private" }, { status }),
  );
  replies.push(Response.json({ items: [null] }));
  t.mock.method(globalThis, "fetch", async () => replies.shift());
  for (const status of [401, 403, 404, 422, 503, 0]) {
    await assert.rejects(
      getJobs("/jobs", signal),
      (error) =>
        error instanceof JobError && error.status === status && !error.message.includes("private"),
    );
  }
});

test("guest registration and login return to the posting and original search page", () => {
  const params = new URLSearchParams(
    "q=R%26D&location=Rome&work_mode=Remote&employment_type=Internship&page=2",
  );
  const guest = accountLinks(params, "17");
  const from = (link) => accountLinks(new URLSearchParams(link.split("?")[1]));
  const registration = from(guest.login);
  const login = from(registration.register);
  assert.equal(
    guest.login,
    "#/login?q=R%26D&location=Rome&work_mode=Remote&employment_type=Internship&job=17&page=2",
  );
  assert.equal(login.login, guest.login);
  assert.equal(login.afterLogin, "#/jobs/17?" + params);
  assert.equal(from(login.login).afterLogin, login.afterLogin);
});

test("account destinations allow only local job identifiers and search fields", () => {
  for (const job of ["", "0", "1.5", "-7", "//example.test", "1#/account", "9".repeat(30)]) {
    const links = accountLinks(new URLSearchParams({ job, next: "https://example.test" }));
    assert.deepEqual(links, { login: "#/login", register: "#/register", afterLogin: "#/account" });
  }
  const links = accountLinks(new URLSearchParams("job=1&token=secret&page=-1&next=other"));
  assert.equal(links.login, "#/login?job=1");
  assert.equal(links.afterLogin, "#/jobs/1");
});
