CREATE TABLE IF NOT EXISTS job_read_model (
    job_id uuid PRIMARY KEY,
    employer_id uuid NOT NULL,
    status text NOT NULL,
    title text NOT NULL,
    revision bigint NOT NULL,
    snapshot jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS candidate_read_model (
    candidate_id uuid PRIMARY KEY,
    email text NOT NULL
);

CREATE TABLE IF NOT EXISTS job_feed_progress (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    through_time timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS applications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id uuid NOT NULL REFERENCES job_read_model (job_id) ON DELETE RESTRICT,
    candidate_id uuid NOT NULL REFERENCES candidate_read_model (candidate_id) ON DELETE RESTRICT,
    cover_letter text NOT NULL CHECK (char_length(cover_letter) BETWEEN 20 AND 1000),
    resume_url text CHECK (
        resume_url ~* '^https?://[^/?#[:space:]]' AND resume_url !~ '[[:space:][:cntrl:]]'
    ),
    status text NOT NULL DEFAULT 'Submitted' CHECK (status IN ('Submitted','Reviewed','Rejected')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (job_id, candidate_id)
);

CREATE INDEX IF NOT EXISTS applications_candidate_order ON applications (candidate_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS applications_job_order ON applications (job_id, created_at DESC, id DESC);
