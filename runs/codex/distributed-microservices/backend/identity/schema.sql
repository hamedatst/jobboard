CREATE TABLE IF NOT EXISTS users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL,
    password_hash text NOT NULL,
    role text NOT NULL CHECK (role IN ('Candidate', 'Employer')),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users (lower(email));

CREATE TABLE IF NOT EXISTS candidate_announcements (
    candidate_id uuid PRIMARY KEY REFERENCES users (id),
    published boolean NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS candidate_announcements_pending
    ON candidate_announcements (candidate_id) WHERE NOT published;

-- Also announce candidates registered on earlier milestones.
INSERT INTO candidate_announcements (candidate_id)
SELECT id FROM users WHERE role = 'Candidate'
ON CONFLICT DO NOTHING;
