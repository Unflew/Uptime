CREATE TABLE uploaded_files (name TEXT PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE INDEX uploaded_files_user_id_idx ON uploaded_files(user_id);
