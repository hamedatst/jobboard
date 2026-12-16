CREATE TABLE IF NOT EXISTS access_tokens (
    token_hash bytea PRIMARY KEY,
    user_id bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS access_tokens_expiry ON access_tokens (expires_at);
