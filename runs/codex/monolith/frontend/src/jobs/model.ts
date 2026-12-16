import type { Page } from "../api";

export const workModes = ["Remote", "Hybrid", "On-site"] as const;
export const employmentTypes = ["Full-time", "Part-time", "Internship"] as const;

export type Fields = {
  title: string;
  company_name: string;
  location: string;
  description: string;
  work_mode: (typeof workModes)[number];
  employment_type: (typeof employmentTypes)[number];
};

export type Job = Fields & {
  id: number;
  employer_id: number;
  created_at: string;
  updated_at: string;
  status: "Published" | "Closed";
};

export type JobPage = Page<Job>;

export const textFields = {
  title: { label: "Job title", min: 3, max: 120 },
  company_name: { label: "Company name", min: 2, max: 100 },
  location: { label: "Location", min: 2, max: 100 },
  description: { label: "Job description", min: 30, max: 5000 },
};

export type FieldErrors = Partial<Record<keyof Fields, string>>;

export function validateJob(fields: Fields): FieldErrors {
  const errors: FieldErrors = {};
  for (const key of Object.keys(textFields) as Array<keyof typeof textFields>) {
    const { min, max } = textFields[key];
    const size = Array.from(fields[key].trim()).length;
    if (fields[key].includes("\0")) errors[key] = "Remove unsupported control characters.";
    else if (size < min || size > max) errors[key] = `Enter ${min}–${max} characters.`;
  }
  if (!workModes.includes(fields.work_mode)) errors.work_mode = "Select a work mode.";
  if (!employmentTypes.includes(fields.employment_type))
    errors.employment_type = "Select an employment type.";
  return errors;
}

export function searchParams(input: FormData | URLSearchParams) {
  const params = new URLSearchParams();
  for (const key of ["q", "location", "work_mode", "employment_type"]) {
    const value = String(input.get(key) ?? "").trim();
    if (value) params.set(key, value);
  }
  return params;
}

export function pageNumber(params: URLSearchParams, key = "page") {
  const page = Number(params.get(key));
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

export function pageLink(path: string, filters: URLSearchParams, page: number) {
  const params = new URLSearchParams(filters);
  if (page > 1) params.set("page", String(page));
  else params.delete("page");
  return params.size ? path + "?" + params : path;
}

// Keep the selected posting and its results page across registration and login.
// Build local destinations from known fields so a URL cannot supply a redirect.
export function accountLinks(params: URLSearchParams, jobId = params.get("job")) {
  if (!jobId || !/^[1-9]\d*$/.test(jobId) || !Number.isSafeInteger(Number(jobId))) {
    return { login: "#/login", register: "#/register", afterLogin: "#/account" };
  }
  const filters = searchParams(params);
  const page = pageNumber(params);
  const afterLogin = pageLink("#/jobs/" + jobId, filters, page);
  filters.set("job", jobId);
  return {
    login: pageLink("#/login", filters, page),
    register: pageLink("#/register", filters, page),
    afterLogin,
  };
}
