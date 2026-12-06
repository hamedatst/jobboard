import assert from "node:assert/strict";
import test from "node:test";
import { getHealth } from "../src/health.ts";

test("checks the same-origin API again after an outage", async (t) => {
  const responses = [
    Response.json({ status: "ok" }),
    Response.json({ status: "unavailable" }, { status: 503 }),
    Response.json({ status: "ok" }),
  ];
  const fetch = t.mock.method(globalThis, "fetch", async () => responses.shift());
  const { signal } = new AbortController();
  for (const expected of ["ready", "unavailable", "ready"]) {
    assert.equal(await getHealth(signal), expected);
  }
  assert.equal(fetch.mock.callCount(), 3);
  for (const { arguments: [url, options] } of fetch.mock.calls) {
    assert.equal(url, "/api/health");
    assert.equal(options.cache, "no-store");
  }
});

test("network errors never expose exception details", async (t) => {
  t.mock.method(globalThis, "fetch", async () => {
    throw new Error("private network details");
  });
  assert.equal(await getHealth(new AbortController().signal), "unreachable");
});

test("proxy errors and invalid successful responses are not healthy", async (t) => {
  const responses = [
    new Response(null, { status: 502 }),
    new Response("<html></html>"),
    Response.json(null),
    Response.json({ status: "unknown" }),
  ];
  for (const response of responses) {
    t.mock.method(globalThis, "fetch", async () => response);
    assert.equal(await getHealth(new AbortController().signal), "unreachable");
  }
});
