# Software Requirements Specification

## Project overview

- Version: 1.0
- Project type: Master's thesis main experimental study
- Architecture: Defined by the applicable architecture specification
- Stack: React, TypeScript, FastAPI, PostgreSQL, Docker Compose

Develop a small recruitment platform connecting employers and job seekers. Employers can publish and manage job opportunities; candidates can search for jobs and submit applications.

The application is designed as a common experimental case study for evaluating AI coding agents across software architectural styles.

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
- No email verification is required.

## Authentication and authorization

Registered users can log in and log out.

Acceptance criteria:

- Valid credentials provide an authenticated session.
- Invalid credentials are rejected.
- Candidates cannot access employer-only operations.
- Employers cannot modify other employers' jobs.
- Users cannot access another candidate's private applications.
- Unauthenticated users cannot access protected actions.
- Logging out clears the access token and authenticated user state from the frontend.
- After logout, protected frontend pages require the user to log in again.
- Logout is client-side only. Previously issued access tokens remain valid until expiration.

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
- Job deletion is excluded from the project scope.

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

File uploads are outside the project scope.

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

The frontend must provide a complete, modern, professional, responsive, accessible, and maintainable user interface suitable for a recruitment platform.

All functional requirements must remain supported through coherent guest, candidate, and employer workflows.

### User interface, user experience, and frontend quality

**UI-01 — Visual design**

Provide a professional visual design with coherent typography, color palette, spacing, alignment, and visual hierarchy.

**UI-02 — Visual consistency**

Apply consistent design conventions across navigation, buttons, forms, cards, tables, dashboards, and status indicators.

**UI-03 — Complete interfaces**

Provide complete interfaces for all required user-facing workflows. Avoid unfinished layouts, placeholder content, dead controls, and unnecessary temporary elements.

**UI-04 — Responsive design**

Support usable layouts across desktop, tablet, and mobile devices.

Verify representative pages at viewport widths of 320, 375, 768, and 1280 pixels without unintended page-level horizontal overflow, inaccessible controls, or overlapping content.

**UI-05 — Navigation and usability**

Provide clear navigation, meaningful labels, discoverable actions, and appropriate feedback.

Users must be able to complete the required workflows without unnecessary complexity.

**UI-06 — Application states**

Provide appropriate loading, empty, validation, error, and success states where applicable.

Error messages must be understandable without exposing sensitive implementation details.

**UI-07 — Accessibility**

Follow established web accessibility practices, including semantic markup, accessible form labels, keyboard navigation, visible focus indicators, accessible names for interactive controls, and sufficient color contrast.

Information must not be communicated through color alone.

**UI-08 — Component-based frontend organization**

Follow idiomatic React and TypeScript development practices.

Organize the frontend into focused, maintainable, and reusable components where appropriate.

Avoid unnecessarily concentrating unrelated responsibilities within a single component.

**UI-09 — Separation of concerns**

Maintain appropriate separation between presentation, application state, API communication, reusable logic, shared types, and styling.

JSX and TSX are permitted according to standard React conventions.

Authoritative business rules and security enforcement must remain in the appropriate backend components.

**UI-10 — Styling and design conventions**

Use a coherent and maintainable styling approach. Prefer reusable design conventions over unnecessary duplication and inconsistent styling.

Document additional frontend libraries and relevant design decisions.

**UI-11 — Frontend code quality**

Use readable code, meaningful naming, appropriate TypeScript typing, component composition, and maintainable state management.

Avoid unnecessary complexity, duplicated logic, unsafe type usage, and excessive dependencies.

**UI-12 — Functional and architectural preservation**

Preserve the required user workflows, API contracts, authentication and authorization behavior, database integrity, and applicable architectural constraints.

Do not introduce unrelated features outside the SRS.

**UI-13 — Verification and reproducibility**

Verify representative user workflows, responsive layouts, accessibility-related behavior, frontend compilation, and functional regression tests.

Document verification procedures, additional dependencies, and relevant setup instructions.

### Frontend implementation freedom

The implementation agent may choose suitable visual design conventions, component organization, styling methods, frontend libraries, and state management approaches.

No particular visual template, CSS framework, component library, design system, or frontend directory structure is mandatory.

All implementation choices must remain compatible with React, TypeScript, the SRS, and the applicable architecture specification.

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

### Shared API contract

The following external API conventions apply to all
implementations. Additional response fields are permitted
provided they do not expose sensitive information.

#### Authentication

- Registration accepts `email`, `password`, and `role`.
- Role values are `Candidate` and `Employer`.
- Successful registration returns HTTP 201 and a user object.
- Login accepts `email` and `password`.
- Successful login returns HTTP 200 and an `access_token`.
- Protected requests use `Authorization: Bearer <access_token>`.
- `GET /api/auth/me` returns HTTP 200 and a user object.
- User objects contain `id`, `email`, and `role`.
- Passwords, password hashes, and unrelated credentials must
  never appear in user responses.
- Access tokens must expire according to a documented policy.
- Token survival across backend restarts is not required.
- Case-insensitive email uniqueness is mandatory.

#### Job resources

Job objects contain:

- `id`
- `employer_id`
- `title`
- `company_name`
- `description`
- `location`
- `work_mode`
- `employment_type`
- `status`
- `created_at`
- `updated_at`

Job creation accepts the six required descriptive fields.
The initial status defaults to `Published`.

Job updates accept the applicable editable fields, including
`status`.

Successful job creation returns HTTP 201 and the job object.
Successful job updates and published-job detail requests
return HTTP 200 and the job object.

#### Application resources

Application submission accepts `cover_letter` and optional
`resume_url`.

A supplied resume URL must be a valid absolute HTTP or HTTPS
URL. Omitting it or supplying null is permitted.

Application objects contain:

- `id`
- `job_id`
- `candidate_id`
- `cover_letter`
- `resume_url`
- `status`
- `created_at`
- `updated_at`

Candidate application listings also contain `job_title`.
Employer applicant listings also contain `candidate_email`.

Successful application submission returns HTTP 201 and the
application object.

Status updates accept a `status` field and return HTTP 200
and the updated application object.

Submission to an existing closed job returns HTTP 409.

#### Search and pagination

`GET /api/jobs` supports these optional query parameters:

| Parameter | Meaning |
|---|---|
| `q` | Case-insensitive substring search of title or company |
| `location` | Case-insensitive substring filter |
| `work_mode` | Exact work-mode value |
| `employment_type` | Exact employment-type value |
| `page` | Page number, starting at 1 |
| `page_size` | Positive number of records per page |

When multiple filters are supplied, all applicable filter
conditions must be satisfied.

All list endpoints return HTTP 200 with a JSON object
containing:

- `items`: array of resource objects.
- `page`: current page number.
- `page_size`: requested or default page size.
- `total`: total matching records before pagination.

The default page number is 1 and default page size is 10.
Invalid pagination values return HTTP 422.

Public job listings include only published jobs, ordered by
creation time from newest to oldest. Pagination must not
omit or duplicate records when the dataset is unchanged.

Employer job listings include their own published and closed
jobs.

#### General conventions

- Resource identifiers may be integers or strings, but must
  be represented consistently.
- Timestamps use ISO 8601 with timezone information.
- Error responses must not expose sensitive information.
- Error response field names are not prescribed.
- Incorrect credentials return HTTP 401.
- Insufficient permissions return HTTP 403.
- Missing resources return HTTP 404.
- Invalid input returns HTTP 422.
- Duplicate registrations and applications return HTTP 409.

#### Health endpoint and recovery

`GET /api/health` returns a JSON object with HTTP 200 when
the backend and required database are available.

When the backend is reachable but PostgreSQL is unavailable,
the health endpoint returns HTTP 503.

After PostgreSQL recovers, normal health and required
application operations must recover without data loss.

Internal health response field names are not prescribed.

## Non-functional requirements

NFR-01 — Architecture: The implementation must conform to the applicable architecture specification and maintain clearly defined component responsibilities.

NFR-02 — Persistence and reliability: Jobs, users, and applications must survive application restarts and container recreation when persistent storage is retained. The application must recover after a temporary database outage.

NFR-03 — Security: Password hashing, role-based authorization, input validation, and secrets supplied through environment variables.

NFR-04 — Reproducibility: Docker Compose must allow the complete application to run locally with documented setup steps.

NFR-05 — Testability: Automated backend tests must verify core functionality and permission rules. Include a repeatable frontend smoke-test procedure.

NFR-06 — Maintainability: Code must be reasonably organized, readable, and separated by responsibility.

NFR-07 — Documentation: Provide a README with installation, startup, configuration, database initialization, and testing commands.

NFR-08 — Frontend quality: The frontend must satisfy UI-01 through UI-13.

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

These scenarios form the basis of shared functional evaluation tests.

Additional frontend quality evaluation must include:

- Inspection of visual quality and consistency across the required pages.
- Verification of representative guest, candidate, and employer workflows.
- Responsive layout checks at the specified viewport widths.
- Verification of relevant loading, empty, error, validation, and success states.
- Accessibility-related automated and manual checks.
- Review of frontend organization, component reusability, styling, and TypeScript code quality.
- Frontend compilation and functional regression testing.

Apply the same predefined evaluation criteria, test fixtures, browser settings, and scoring rubrics across comparable experimental runs.

## Project exclusions

The project will not implement:

- Real résumé file uploads
- Messaging or notifications
- Social login, password reset, or email verification
- Payment processing
- AI job recommendations
- Map integration
- Admin panels
- Analytics dashboards
- Cloud production deployment

## Completion criteria

An implementation is considered complete when:

1. The application starts using documented commands.
2. The frontend communicates correctly with the backend.
3. PostgreSQL stores all required persistent data.
4. The required user workflows are operational.
5. Core automated tests execute and their results are recorded.
6. Known limitations and failed requirements are documented.
7. The implementation satisfies the applicable architecture specification.
8. Frontend requirements UI-01 through UI-13 are evaluated and their outcomes are recorded.
9. Final functional regression checks are executed after frontend improvements.

Failure to meet these criteria must be recorded during the experiment rather than concealed.
