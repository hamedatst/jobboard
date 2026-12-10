import assert from "node:assert/strict";
import test from "node:test";
import { AccountError, currentUser, login, register } from "../src/accounts/api.ts";
import { beginSession, pageFor, restoreSession, signOut } from "../src/accounts/session.ts";
import { validateFields } from "../src/accounts/validation.ts";

const user = { id: 42, email: "person@example.test", role: "Employer" };
const credentials = { email: user.email, password: " secret " };
const { signal } = new AbortController();

function useStorage(t) {
  const values = new Map();
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: (key) => values.delete(key),
    },
  });
  t.after(() => { delete globalThis.sessionStorage; });
  return values;
}

test("registration validates fields without modifying passwords", () => {
  assert.deepEqual(validateFields(credentials.email, credentials.password, true), {});
  assert.ok(validateFields("bad@", "password", true).email);
  assert.ok(validateFields(user.email, "1234567", true).password);
  assert.ok(validateFields(user.email, "😀😀😀😀", true).password);
  assert.ok(validateFields(user.email, "", false).password);
  assert.deepEqual(validateFields(user.email, "short", false), {});
});

test("registration, login, bearer identity and logout guard", async (t) => {
  const values = useStorage(t);
  const token = "opaque-token";
  const replies = [
    Response.json(user, { status: 201 }),
    Response.json({ access_token: token, expires_in: 3600 }),
    Response.json(user),
  ];
  const fetch = t.mock.method(globalThis, "fetch", async () => replies.shift());
  const registration = { ...credentials, role: user.role };
  assert.deepEqual(await register(registration, signal), user);
  assert.equal(restoreSession().kind, "guest");
  const session = await login(credentials, signal);
  assert.equal(session.token, token);
  assert.equal(beginSession(session).kind, "checking");
  assert.deepEqual(restoreSession(), { kind: "checking", session });
  assert.deepEqual([...values.values()], [JSON.stringify(session)]);
  const identity = await currentUser(session.token, signal);
  assert.deepEqual(identity, user);
  assert.equal(pageFor("#/account", { kind: "signedIn", session, user: identity }), "account");
  const guest = signOut();
  assert.equal(guest.kind, "guest");
  assert.ok(!("user" in guest) && !("session" in guest));
  assert.equal(values.size, 0);
  assert.equal(pageFor("#/account", guest), "login");
  assert.equal(pageFor("#/account", restoreSession()), "login");
  assert.equal(pageFor("", guest), "jobs");
  assert.equal(pageFor("#/status", guest), "status");
  assert.equal(pageFor("#/register", guest), "register");
  const calls = fetch.mock.calls.map((call) => call.arguments);
  assert.deepEqual(calls.map(([url]) => url), ["/api/auth/register", "/api/auth/login", "/api/auth/me"]);
  assert.deepEqual(JSON.parse(calls[0][1].body), registration);
  assert.deepEqual(JSON.parse(calls[1][1].body), credentials);
  assert.equal(calls[2][1].headers.Authorization, "Bearer " + token);
  assert.equal(calls[2][1].cache, "no-store");
});

test("logout never puts a click event in the guest message", (t) => {
  const values = useStorage(t);
  beginSession({ token: "candidate-token", expiresAt: Date.now() + 60_000 });
  const click = { _reactName: "onClick", nativeEvent: {}, target: {}, currentTarget: {} };
  const guest = signOut(click);
  assert.equal(values.has("jobboard.session"), false);
  assert.deepEqual(guest, { kind: "guest", message: "You’ve logged out." });
  assert.equal(pageFor("#/login", guest), "login");
  assert.equal(pageFor("#/account", guest), "login");
  assert.equal(pageFor("#/me/applications", restoreSession()), "login");
  assert.deepEqual(signOut(), guest);
  const expired = "Your session expired. Please log in again.";
  assert.deepEqual(signOut(expired), { kind: "guest", message: expired });
});

test("expired or malformed sessions cannot restore private data", (t) => {
  const values = useStorage(t);
  beginSession({ token: "expired", expiresAt: Date.now() - 1 });
  assert.equal(restoreSession().kind, "guest");
  assert.equal(values.size, 0);
  values.set("jobboard.session", "{");
  assert.equal(restoreSession().kind, "guest");
  assert.equal(values.size, 0);
});

test("HTTP failures and unexpected roles never expose server data", async (t) => {
  const statuses = [401, 409, 422, 503];
  const replies = statuses.map((status) => Response.json({ detail: "private" }, { status }));
  replies.push(Response.json({ ...user, role: "admin" }));
  t.mock.method(globalThis, "fetch", async () => replies.shift());
  for (const status of [...statuses, 0]) {
    await assert.rejects(currentUser("token", signal), (error) =>
      error instanceof AccountError && error.status === status && !error.message.includes("private"));
  }
});

test("logout guards every private route after navigation and reload for either role", (t) => {
  const values = useStorage(t);
  for (const [role, routes] of [
    ["Employer", ["#/account", "#/employer/jobs", "#/employer/jobs/7/applications"]],
    ["Candidate", ["#/account", "#/me/applications"]],
  ]) {
    const session = { token: "temporary", expiresAt: Date.now() + 60_000 };
    beginSession(session);
    const signedIn = { kind: "signedIn", session, user: { ...user, role } };
    const guest = signOut();
    assert.equal(values.size, 0);
    for (const route of routes) {
      assert.ok(!["forbidden", "login"].includes(pageFor(route, signedIn)));
      assert.equal(pageFor(route, guest), "login");
      assert.equal(pageFor(route, restoreSession()), "login");
    }
  }
});
