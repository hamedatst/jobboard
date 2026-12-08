export const statuses = ["Submitted", "Reviewed", "Rejected"] as const;
export type Status = (typeof statuses)[number];

export type Submission = { cover_letter: string; resume_url: string | null };
export type Application = Submission & {
  id: number;
  job_id: number;
  candidate_id: number;
  status: Status;
  created_at: string;
  updated_at: string;
};
export type TrackedApplication = Application & { job_title: string };
export type Applicant = Application & { candidate_email: string };
export type Access = { token: string; logout: (message: string) => void };

export function validResume(value: string) {
  if (
    !/^https?:\/\/[^/?#]/i.test(value) ||
    /[\s\x00-\x1f\x7f\\<>"{}|`^]|%(?![\da-f]{2})/i.test(value)
  )
    return false;
  try {
    const host = new URL(value).hostname;
    return host.length > 0 && !host.startsWith(".") && !host.includes("..");
  } catch {
    return false;
  }
}

export function validateSubmission(fields: Submission) {
  const errors: Partial<Record<keyof Submission, string>> = {};
  const length = Array.from(fields.cover_letter.trim()).length;
  if (length < 20 || length > 1000 || fields.cover_letter.includes("\0"))
    errors.cover_letter = "Enter a cover letter of 20–1,000 characters.";
  if (fields.resume_url !== null && !validResume(fields.resume_url))
    errors.resume_url = "Enter a full URL starting with http:// or https://.";
  return errors;
}
