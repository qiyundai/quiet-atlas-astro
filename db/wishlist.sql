CREATE TABLE IF NOT EXISTS wishlist (
  email TEXT PRIMARY KEY NOT NULL COLLATE NOCASE,
  requested_at INTEGER NOT NULL,
  consent_text TEXT NOT NULL,
  source TEXT NOT NULL,
  confirm_hash TEXT UNIQUE,
  confirmed_at INTEGER,
  unsubscribe_token TEXT NOT NULL UNIQUE,
  demo_sent_at INTEGER,
  release_sent_at INTEGER,
  CHECK ((confirmed_at IS NULL) = (confirm_hash IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS wishlist_pending ON wishlist(requested_at) WHERE confirmed_at IS NULL;
CREATE TABLE IF NOT EXISTS wishlist_limits (
  bucket TEXT PRIMARY KEY NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS wishlist_expiry ON wishlist_limits(expires_at);
