CREATE TABLE monitors (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    url TEXT NOT NULL,
    interval_seconds INTEGER NOT NULL CHECK (interval_seconds BETWEEN 60 AND 86400),
    next_check_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    checked_at TIMESTAMPTZ,
    status_code INTEGER,
    is_up BOOLEAN,
    response_ms BIGINT
);
CREATE INDEX monitors_due_idx ON monitors(next_check_at);
CREATE INDEX monitors_user_idx ON monitors(user_id);
