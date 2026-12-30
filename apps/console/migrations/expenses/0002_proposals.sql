CREATE TABLE proposal_events (
  id TEXT PRIMARY KEY NOT NULL,
  actor TEXT NOT NULL,
  source TEXT NOT NULL,
  retry_key TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('submit', 'approve', 'dismiss')),
  digest TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  requested INTEGER NOT NULL CHECK (requested > 0),
  affected INTEGER NOT NULL CHECK (affected BETWEEN 0 AND requested),
  pending_count INTEGER,
  pending_bytes INTEGER,
  daily_submissions INTEGER,
  UNIQUE (actor, retry_key),
  CONSTRAINT pending_selection CHECK (action = 'submit' OR requested = affected),
  CONSTRAINT queue_capacity CHECK (pending_count <= 500 AND pending_bytes <= 4194304 AND daily_submissions <= 100)
);

CREATE INDEX recent_submissions ON proposal_events (actor, created_at) WHERE action = 'submit';

CREATE TABLE expense_proposals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch TEXT NOT NULL REFERENCES proposal_events(id),
  kind TEXT NOT NULL CHECK (kind IN ('expense', 'task')),
  dedupe TEXT,
  payload TEXT CHECK (payload IS NULL OR json_valid(payload)),
  decision TEXT REFERENCES proposal_events(id),
  CHECK ((decision IS NULL) = (dedupe IS NOT NULL) AND (decision IS NULL) = (payload IS NOT NULL))
);

CREATE UNIQUE INDEX pending_proposals ON expense_proposals (kind, dedupe) WHERE decision IS NULL;
CREATE INDEX proposals_by_batch ON expense_proposals (batch);
CREATE INDEX proposals_by_decision ON expense_proposals (decision);
