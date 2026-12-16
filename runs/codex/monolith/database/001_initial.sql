BEGIN;

CREATE TABLE users (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email text NOT NULL,
    password_hash text NOT NULL,
    role text NOT NULL CHECK (role IN ('Candidate', 'Employer')),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX users_email_lower_key ON users (lower(email));

CREATE TABLE jobs (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    employer_id bigint NOT NULL REFERENCES users (id),
    title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 120),
    company_name text NOT NULL CHECK (char_length(company_name) BETWEEN 2 AND 100),
    description text NOT NULL CHECK (char_length(description) BETWEEN 30 AND 5000),
    location text NOT NULL CHECK (char_length(location) BETWEEN 2 AND 100),
    work_mode text NOT NULL CHECK (work_mode IN ('Remote', 'Hybrid', 'On-site')),
    employment_type text NOT NULL CHECK (employment_type IN ('Full-time', 'Part-time', 'Internship')),
    status text NOT NULL DEFAULT 'Published' CHECK (status IN ('Published', 'Closed')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE applications (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    job_id bigint NOT NULL REFERENCES jobs (id),
    candidate_id bigint NOT NULL REFERENCES users (id),
    cover_letter text NOT NULL CHECK (char_length(cover_letter) BETWEEN 20 AND 1000),
    resume_url text,
    status text NOT NULL DEFAULT 'Submitted' CHECK (status IN ('Submitted', 'Reviewed', 'Rejected')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (job_id, candidate_id)
);

COMMIT;
