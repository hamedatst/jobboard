import type { Page } from "./Pagination";

export const workModes = ["Remote", "Hybrid", "On-site"];
export const employmentTypes = ["Full-time", "Part-time", "Internship"];

export type Job = {
  id: number;
  employer_id: number;
  title: string;
  company_name: string;
  description: string;
  location: string;
  work_mode: string;
  employment_type: string;
  status: "Published" | "Closed";
  created_at: string;
  updated_at: string;
};

export type JobPage = Page<Job>;

export function postingDate(job: Job) {
  return new Date(job.created_at).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}
