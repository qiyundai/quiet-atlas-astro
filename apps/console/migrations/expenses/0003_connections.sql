CREATE TABLE expense_connections (
  id TEXT PRIMARY KEY NOT NULL,
  fingerprint TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  expires INTEGER NOT NULL CHECK (expires > created_at),
  revoked_at INTEGER,
  revoked_by TEXT,
  revoke_key TEXT UNIQUE,
  CHECK ((revoked_at IS NULL) = (revoked_by IS NULL) AND (revoked_at IS NULL) = (revoke_key IS NULL))
);
