CREATE TABLE IF NOT EXISTS jobs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    employer_id uuid NOT NULL,
    title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 120),
    company_name text NOT NULL CHECK (char_length(company_name) BETWEEN 2 AND 100),
    description text NOT NULL CHECK (char_length(description) BETWEEN 30 AND 5000),
    location text NOT NULL CHECK (char_length(location) BETWEEN 2 AND 100),
    work_mode text NOT NULL CHECK (work_mode IN ('Remote', 'Hybrid', 'On-site')),
    employment_type text NOT NULL CHECK (employment_type IN ('Full-time', 'Part-time', 'Internship')),
    status text NOT NULL DEFAULT 'Published' CHECK (status IN ('Published', 'Closed')),
    revision bigint NOT NULL DEFAULT 1,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS jobs_public_order ON jobs (created_at DESC, id DESC) WHERE status = 'Published';
CREATE INDEX IF NOT EXISTS jobs_owner_order ON jobs (employer_id, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS job_outbox (
    sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    payload jsonb NOT NULL
);
