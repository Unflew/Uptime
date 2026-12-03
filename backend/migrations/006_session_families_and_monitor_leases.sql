CREATE TABLE refresh_families (
    id BIGSERIAL PRIMARY KEY,
    revoked BOOLEAN NOT NULL DEFAULT FALSE
);
ALTER TABLE refresh_sessions ADD COLUMN family_id BIGINT REFERENCES refresh_families(id);
ALTER TABLE refresh_sessions ADD COLUMN consumed BOOLEAN NOT NULL DEFAULT FALSE;
DO $$
DECLARE session_row RECORD; new_family BIGINT;
BEGIN
    FOR session_row IN SELECT id FROM refresh_sessions LOOP
        INSERT INTO refresh_families DEFAULT VALUES RETURNING id INTO new_family;
        UPDATE refresh_sessions SET family_id = new_family WHERE id = session_row.id;
    END LOOP;
END $$;
ALTER TABLE refresh_sessions ALTER COLUMN family_id SET NOT NULL;
CREATE INDEX refresh_sessions_family_idx ON refresh_sessions(family_id);
ALTER TABLE monitors ADD COLUMN lease_until TIMESTAMPTZ;
ALTER TABLE monitors ADD COLUMN lease_version BIGINT NOT NULL DEFAULT 0;
