CREATE TABLE IF NOT EXISTS job_read_model (
    job_id uuid PRIMARY KEY,
    employer_id uuid NOT NULL,
    status text NOT NULL,
    title text NOT NULL,
    revision bigint NOT NULL,
    snapshot jsonb NOT NULL
);
