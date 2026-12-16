import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ApiError } from "../src/api.ts";
import { pageLink, pageNumber, validateJob } from "../src/jobs/model.ts";

const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const palette = Object.fromEntries(
  [...css.matchAll(/--([\w-]+):\s*#([\da-f]{3,6});/gi)].map(([, token, hex]) => [token, hex]),
);

function luminance(token) {
  let value = palette[token];
  assert.ok(value, "Unknown color " + token);
  if (value.length === 3) value = Array.from(value, (c) => c + c).join("");
  const channels = value.match(/../g).map((hex) => {
    const s = parseInt(hex, 16) / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

function contrast(first, second) {
  const values = [first, second].map(luminance);
  return (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
}

test("text, actions and status palettes meet WCAG AA text contrast", (t) => {
  const pairs = [
    ["ink", "paper"],
    ["ink", "canvas"],
    ["muted", "paper"],
    ["muted", "canvas"],
    ["accent", "paper"],
    ["accent", "canvas"],
    ["deep", "paper"],
    ["deep", "tint"],
    ["blue", "blue-bg"],
    ["danger", "paper"],
    ["danger", "danger-bg"],
    ["closed-ink", "closed-bg"],
    ["accent", "sky"],
    ["hero-copy", "sky"],
    ["placeholder", "paper"],
    ["tag-ink", "tag-bg"],
  ];
  for (const [fg, bg] of pairs) {
    const ratio = contrast(fg, bg);
    assert.ok(ratio >= 4.5, fg + " on " + bg + ": " + ratio);
  }
  t.diagnostic(
    "Minimum text contrast " + Math.min(...pairs.map(([a, b]) => contrast(a, b))).toFixed(2) + ":1",
  );
});

test("focus indicators and input outlines contrast with their surroundings", (t) => {
  const pairs = [
    ["control", "paper"],
    ["focus", "paper"],
    ["focus", "canvas"],
    ["focus", "tint"],
  ];
  for (const [fg, bg] of pairs) assert.ok(contrast(fg, bg) >= 3, fg + " on " + bg);
  t.diagnostic(
    "Minimum control contrast " +
      Math.min(...pairs.map(([a, b]) => contrast(a, b))).toFixed(2) +
      ":1",
  );
});

test("applicant pagination preserves the employer list page independently", () => {
  const context = new URLSearchParams("jobs_page=3");
  const target = pageLink("#/employer/jobs/7/applications", context, 2);
  const params = new URLSearchParams(target.split("?")[1]);
  assert.equal(pageNumber(params), 2);
  const previous = pageNumber(params, "jobs_page");
  assert.equal(
    pageLink("#/employer/jobs", new URLSearchParams(), previous),
    "#/employer/jobs?page=3",
  );
  assert.equal(
    pageLink("#/employer/jobs/7/applications", context, 1),
    "#/employer/jobs/7/applications?jobs_page=3",
  );
  assert.equal(pageNumber(new URLSearchParams("jobs_page=-5"), "jobs_page"), 1);
});

test("outage feedback distinguishes unavailable service from invalid credentials", () => {
  assert.match(new ApiError(503).message, /temporarily unavailable/i);
  assert.match(new ApiError(401).message, /log in again/i);
});

test("job text fields flag unsupported control characters before submission", () => {
  const fields = {
    title: "Analyst",
    company_name: "Paper",
    location: "Ferrara",
    description: "Evaluate the quality of public data.",
    work_mode: "Remote",
    employment_type: "Full-time",
  };
  for (const name of ["title", "company_name", "location", "description"]) {
    assert.ok(validateJob({ ...fields, [name]: fields[name] + "\0" })[name]);
  }
});
