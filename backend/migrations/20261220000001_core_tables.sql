-- Users and their API sessions.
CREATE TABLE users (
    id            BIGSERIAL PRIMARY KEY,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_key ON users (lower(email));

CREATE TABLE sessions (
    id           BIGSERIAL PRIMARY KEY,
    user_id      BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_digest BYTEA NOT NULL UNIQUE,
    expires_at   TIMESTAMPTZ NOT NULL,
    last_used_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ip           TEXT,
    user_agent   TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_id_idx ON sessions (user_id);

-- Documents sent out for signature.
CREATE TABLE documents (
    id                 BIGSERIAL PRIMARY KEY,
    owner_id           BIGINT NOT NULL REFERENCES users (id),
    title              TEXT NOT NULL,
    message            TEXT,
    status             TEXT NOT NULL DEFAULT 'draft'
                       CHECK (status IN ('draft', 'sent', 'completed', 'declined', 'voided')),
    sequential_signing BOOLEAN NOT NULL DEFAULT FALSE,
    page_count         INTEGER NOT NULL CHECK (page_count > 0),
    file_name          TEXT NOT NULL,
    file_size          BIGINT NOT NULL,
    original_path      TEXT NOT NULL,
    original_sha256    TEXT NOT NULL,
    signed_path        TEXT,
    signed_file_sha256 TEXT,
    sent_at            TIMESTAMPTZ,
    completed_at       TIMESTAMPTZ,
    voided_at          TIMESTAMPTZ,
    void_reason        TEXT,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX documents_owner_id_idx ON documents (owner_id);
CREATE INDEX documents_status_idx ON documents (status);
CREATE INDEX documents_created_at_idx ON documents (created_at DESC, id DESC);

CREATE TABLE recipients (
    id                BIGSERIAL PRIMARY KEY,
    document_id       BIGINT NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
    name              TEXT NOT NULL,
    email             TEXT NOT NULL,
    signing_order     INTEGER NOT NULL DEFAULT 1 CHECK (signing_order >= 1),
    status            TEXT NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'sent', 'viewed', 'signed', 'declined')),
    token_salt        BYTEA NOT NULL,
    token_digest      BYTEA NOT NULL UNIQUE,
    sent_at           TIMESTAMPTZ,
    viewed_at         TIMESTAMPTZ,
    signed_at         TIMESTAMPTZ,
    declined_at       TIMESTAMPTZ,
    decline_reason    TEXT,
    signed_ip         TEXT,
    signed_user_agent TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX recipients_document_id_idx ON recipients (document_id);
CREATE UNIQUE INDEX recipients_document_email_key ON recipients (document_id, lower(email));

CREATE TABLE fields (
    id           BIGSERIAL PRIMARY KEY,
    document_id  BIGINT NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
    recipient_id BIGINT NOT NULL REFERENCES recipients (id) ON DELETE CASCADE,
    field_type   TEXT NOT NULL
                 CHECK (field_type IN ('signature', 'initials', 'date', 'text', 'checkbox', 'name', 'email')),
    page         INTEGER NOT NULL CHECK (page >= 1),
    x            DOUBLE PRECISION NOT NULL CHECK (x >= 0 AND x <= 1),
    y            DOUBLE PRECISION NOT NULL CHECK (y >= 0 AND y <= 1),
    width        DOUBLE PRECISION NOT NULL CHECK (width > 0 AND width <= 1),
    height       DOUBLE PRECISION NOT NULL CHECK (height > 0 AND height <= 1),
    required     BOOLEAN NOT NULL DEFAULT TRUE,
    label        TEXT,
    value        TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- Small tolerance for floating point rounding in the editor.
    CHECK (x + width <= 1.000001),
    CHECK (y + height <= 1.000001)
);
CREATE INDEX fields_document_id_idx ON fields (document_id);
CREATE INDEX fields_recipient_id_idx ON fields (recipient_id);

-- Append-only trail. Actor name/email are snapshotted so they survive user deletion.
CREATE TABLE audit_events (
    id           BIGSERIAL PRIMARY KEY,
    document_id  BIGINT NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
    recipient_id BIGINT REFERENCES recipients (id) ON DELETE SET NULL,
    user_id      BIGINT REFERENCES users (id) ON DELETE SET NULL,
    actor_name   TEXT,
    actor_email  TEXT,
    action       TEXT NOT NULL,
    ip           TEXT,
    user_agent   TEXT,
    metadata     JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_events_document_idx ON audit_events (document_id, created_at, id);
