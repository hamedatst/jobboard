# Software Requirements Specification

## Project overview

- Version: 0.1
- Project type: Master's thesis pilot experiment
- Architecture: Simple monolithic web application
- Stack: React, TypeScript, FastAPI, PostgreSQL, Docker Compose

Develop a small recruitment platform connecting employers and job seekers. Employers can publish and manage job opportunities; candidates can search for jobs and submit applications.

The application is designed as an experimental case study for evaluating LLM-assisted software development.

## User roles

- Guest: Can browse published jobs and view job details.
- Candidate: Can browse jobs, submit applications, and view their own applications.
- Employer: Can publish and manage their own jobs, review candidates, and update application statuses.

Each registered account has exactly one role: Candidate or Employer.

## Registration

Users can register with an email address, password, and selected role.

Acceptance criteria:

- Email addresses must be unique (case-insensitively).
- Passwords must contain at least eight characters.
- Passwords must be securely hashed, never stored in plaintext.
- Registration must reject invalid input and duplicate email addresses.
- No email verification is required for the pilot.

## Authentication and authorization

Registered users can log in and log out.

Acceptance criteria:

- Valid credentials provide an authenticated session.
- Invalid credentials are rejected.
- Candidates cannot access employer-only operations.
- Employers cannot modify other employers' jobs.
- Users cannot access another candidate's private applications.
- Unauthenticated users cannot access protected actions.

Use a simple, documented access-token-based authentication approach without implementing third-party login or password recovery.

## Job management

An employer can create, edit, view, and close their own job postings.

Each job must contain:

- Title (3–120 characters)
- Company name (2–100 characters)
- Description (30–5,000 characters)
- Location (2–100 characters)
- Work mode: Remote, Hybrid, or On-site
- Employment type: Full-time, Part-time, or Internship
- Status: Published or Closed

Acceptance criteria:

- New jobs are published by default.
- Required fields are validated.
- Employers can modify only their own jobs.
- Closing a job removes it from public search results.
- Existing applications remain stored after closing a job.
- Job deletion is excluded from this pilot.
- Logging out clears the access token and authenticated user state from the frontend.
- After logout, protected frontend pages require the user to log in again.
- Logout is client-side only. Previously issued access tokens remain valid until expiration.

## Public listings and search

Guests and registered users can browse published jobs.

Acceptance criteria:

- Search by title or company name.
- Optional filters for location, work mode, and employment type.
- Text matching is case-insensitive.
- Results are ordered newest first.
- Results are paginated, with 10 jobs per page by default.
- Users can open a page showing the complete job description.
- Closed jobs are excluded from public search results.

## Application submission

Authenticated candidates can apply for published jobs.

Each application contains:

- Job reference
- Candidate reference
- Cover letter (20–1,000 characters)
- Optional résumé URL
- Submission timestamp
- Application status

Acceptance criteria:

- Candidates can apply only to published jobs.
- A candidate cannot apply twice for the same job.
- Employers cannot submit applications.
- The application is saved in PostgreSQL.
- The initial application status is Submitted.
- Invalid submissions display an appropriate error.

File uploads are outside the scope of the pilot.

## Application tracking and review

Candidates can view their own submitted applications.

Employers can view applications for jobs they own.

Employers can update application statuses to:

- Submitted
- Reviewed
- Rejected

Acceptance criteria:

- Candidates can see the job title, submission date, and current status.
- Employers can see the applicant's email, cover letter, and optional résumé link.
- Only the employer owning the job can update its applications.
- Candidates cannot modify application statuses.

## Frontend

The frontend must provide the following pages:

1. Public job listings and search
2. Job details
3. Registration and login
4. Candidate applications dashboard
5. Employer job management dashboard
6. Create/edit job form
7. Applicants list for each employer-owned job

The interface must be simple, usable, and responsive on desktop and mobile browsers. An elaborate design system is not required.

## Data model

### User

- id
- email (unique)
- password_hash
- role
- created_at

### Job

- id
- employer_id (foreign key → User)
- title
- company_name
- description
- location
- work_mode
- employment_type
- status
- created_at
- updated_at

### Application

- id
- job_id (foreign key → Job)
- candidate_id (foreign key → User)
- cover_letter
- resume_url (nullable)
- status
- created_at
- updated_at

Database constraints:

- Unique application per (job_id, candidate_id).
- Foreign-key integrity must be enforced.
- Job ownership must be checked by the backend.

## API

All endpoints use the /api prefix and JSON request/response bodies, except endpoints without request bodies.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | /api/auth/register | Create an account |
| POST | /api/auth/login | Authenticate a user |
| GET | /api/auth/me | Retrieve current user |
| GET | /api/jobs | Search published jobs |
| GET | /api/jobs/{id} | Get job details |
| POST | /api/jobs | Create a job |
| PATCH | /api/jobs/{id} | Update or close an owned job |
| GET | /api/employer/jobs | List employer's jobs, including closed |
| POST | /api/jobs/{id}/applications | Submit an application |
| GET | /api/me/applications | Candidate's applications |
| GET | /api/jobs/{id}/applications | Employer's job applicants |
| PATCH | /api/applications/{id}/status | Update application status |
| GET | /api/health | Application health check |

Logout is handled by the frontend and does not require a backend API endpoint.

For consistency:

- Invalid input returns HTTP 422.
- Missing or invalid authentication returns HTTP 401.
- Insufficient permissions return HTTP 403.
- Missing resources return HTTP 404.
- Duplicate registration or application returns HTTP 409.
- Successful creation returns HTTP 201.
- List responses include the items and pagination information.

## Non-functional requirements

NFR-01 — Architecture: One backend application with clearly organized modules. No independently deployed backend microservices.

NFR-02 — Data persistence: Jobs, users, and applications must survive application restarts.

NFR-03 — Security: Password hashing, role-based authorization, input validation, and secrets supplied through environment variables.

NFR-04 — Reproducibility: Docker Compose must allow the complete application to run locally with documented setup steps.

NFR-05 — Testability: Automated backend tests must verify core functionality and permission rules. Include a repeatable frontend smoke-test procedure.

NFR-06 — Maintainability: Code must be reasonably organized, readable, and separated by responsibility.

NFR-07 — Documentation: Provide a README with installation, startup, configuration, database initialization, and testing commands.

## Evaluation scenarios

The completed application must demonstrate:

- A candidate and employer can each register and log in.
- An employer can publish a valid job.
- Public users can find the job using search and filters.
- A candidate can submit an application.
- The application remains available after restarting the backend.
- A duplicate application is rejected.
- A candidate cannot publish jobs.
- One employer cannot modify another employer's jobs.
- An employer can view applicants and mark an application as Reviewed.
- A candidate can see the updated status.
- A closed job no longer accepts applications.
- The application can be started using Docker Compose.

These scenarios form the basis of shared evaluation tests.

## Pilot exclusions

The pilot will not implement:

- Real résumé file uploads
- Messaging or notifications
- Social login, password reset, or email verification
- Payment processing
- AI job recommendations
- Map integration
- Admin panels
- Analytics dashboards
- Microservices or asynchronous event brokers
- Cloud production deployment

## Completion criteria

An implementation is considered functionally complete when:

1. The application starts using documented commands.
2. The frontend communicates correctly with the backend.
3. PostgreSQL stores all required persistent data.
4. The required user workflows are operational.
5. Core automated tests execute and their results are recorded.
6. Known limitations and failed requirements are documented.

Failure to meet these criteria must be recorded during the experiment rather than concealed.
