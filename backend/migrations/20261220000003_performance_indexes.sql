-- Indexes for the hot query paths found in review.

-- Dashboard search uses `ILIKE '%term%'` on titles and recipient names/emails.
-- B-tree indexes can't serve a leading wildcard; trigram GIN indexes can.
-- pg_trgm is a trusted extension (PostgreSQL 13+), so the database owner may create it.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX documents_title_trgm_idx ON documents USING gin (title gin_trgm_ops);
CREATE INDEX recipients_name_trgm_idx ON recipients USING gin (name gin_trgm_ops);
CREATE INDEX recipients_email_trgm_idx ON recipients USING gin (email gin_trgm_ops);

-- A member's dashboard: `WHERE owner_id = $1 ORDER BY created_at DESC, id DESC LIMIT n`,
-- plus the per-status counters. Replaces the single-column owner index.
CREATE INDEX documents_owner_created_idx ON documents (owner_id, created_at DESC, id DESC);
CREATE INDEX documents_owner_status_idx ON documents (owner_id, status);
DROP INDEX documents_owner_id_idx;

-- Foreign keys with ON DELETE SET NULL: without an index, deleting a user or a
-- recipient scans the whole audit trail.
CREATE INDEX audit_events_user_id_idx ON audit_events (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX audit_events_recipient_id_idx ON audit_events (recipient_id) WHERE recipient_id IS NOT NULL;

-- Periodic cleanup of expired sessions and finished jobs.
CREATE INDEX sessions_expires_at_idx ON sessions (expires_at);
CREATE INDEX jobs_done_at_idx ON jobs (done_at) WHERE done_at IS NOT NULL;
CREATE INDEX jobs_failed_at_idx ON jobs (failed_at) WHERE failed_at IS NOT NULL;
