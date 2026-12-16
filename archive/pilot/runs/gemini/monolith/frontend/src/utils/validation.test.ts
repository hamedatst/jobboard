import { describe, expect, it } from "vitest";
import { getSafeRedirectTarget, parsePositivePage } from "./navigation";
import {
  isValidHttpUrl,
  validateApplicationFields,
  validateEmail,
  validateJobFields,
  validateLoginPassword,
  validateRegistrationPassword,
} from "./validation";

describe("frontend validation and navigation helpers", () => {
  it("validates email addresses and password requirements", () => {
    expect(validateEmail("  ")).toBe("Email address is required.");
    expect(validateEmail("invalid-email")).toBe("Enter a valid email address.");
    expect(validateEmail("candidate@example.test")).toBeNull();

    expect(validateRegistrationPassword("short")).toBe("Password must be at least 8 characters.");
    expect(validateRegistrationPassword("        ")).toBe("Password cannot be blank.");
    expect(validateRegistrationPassword("StrongPass123")).toBeNull();

    expect(validateLoginPassword("")).toBe("Password is required.");
    expect(validateLoginPassword("x")).toBeNull();
  });

  it("validates SRS job field bounds across all required descriptive fields", () => {
    const invalid = validateJobFields({
      title: "ab",
      companyName: "X",
      location: "Y",
      description: "Too short description.",
    });
    expect(invalid.title).toBe("Title must be between 3 and 120 characters.");
    expect(invalid.companyName).toBe("Company name must be between 2 and 100 characters.");
    expect(invalid.location).toBe("Location must be between 2 and 100 characters.");
    expect(invalid.description).toBe("Description must be between 30 and 5,000 characters.");

    const valid = validateJobFields({
      title: "Backend Engineer",
      companyName: "Acme GmbH",
      location: "Berlin",
      description: "Develop reliable FastAPI and PostgreSQL services across releases.",
    });
    expect(valid).toEqual({});
  });

  it("validates application cover letter bounds and optional HTTP/HTTPS resume URLs", () => {
    expect(isValidHttpUrl("https://example.test/cv.pdf")).toBe(true);
    expect(isValidHttpUrl("http://localhost:3000/cv")).toBe(true);
    expect(isValidHttpUrl("ftp://example.test/cv.pdf")).toBe(false);
    expect(isValidHttpUrl("https://example.test/my cv.pdf")).toBe(false);

    const invalid = validateApplicationFields({
      coverLetter: "Too short",
      resumeUrl: "javascript:alert(1)",
    });
    expect(invalid.coverLetter).toBe("Cover letter must be between 20 and 1,000 characters.");
    expect(invalid.resumeUrl).toBe("Résumé URL must be a valid HTTP or HTTPS URL.");

    const valid = validateApplicationFields({
      coverLetter: "Relevant backend engineering experience with FastAPI and React.",
      resumeUrl: "",
    });
    expect(valid).toEqual({});
  });

  it("sanitizes post-login redirect targets and query page numbers", () => {
    expect(getSafeRedirectTarget("/jobs/42")).toBe("/jobs/42");
    expect(getSafeRedirectTarget(undefined)).toBe("/account");
    expect(getSafeRedirectTarget("https://evil.test")).toBe("/account");
    expect(getSafeRedirectTarget("//evil.test/phish")).toBe("/account");

    expect(parsePositivePage(null)).toBe(1);
    expect(parsePositivePage("0")).toBe(1);
    expect(parsePositivePage("-3")).toBe(1);
    expect(parsePositivePage("abc")).toBe(1);
    expect(parsePositivePage("2")).toBe(2);
  });
});
