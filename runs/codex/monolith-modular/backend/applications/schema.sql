CREATE TABLE IF NOT EXISTS applications (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    job_id bigint NOT NULL REFERENCES jobs(id),
    candidate_id bigint NOT NULL REFERENCES users(id),
    cover_letter text NOT NULL CHECK (char_length(btrim(cover_letter)) BETWEEN 20 AND 1000),
    resume_url text,
    status text NOT NULL DEFAULT 'Submitted' CHECK (status IN ('Submitted', 'Reviewed', 'Rejected')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (job_id, candidate_id)
);

CREATE INDEX IF NOT EXISTS applications_candidate_order ON applications (candidate_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS applications_job_order ON applications (job_id, created_at DESC, id DESC);
