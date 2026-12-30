CREATE TABLE expense_changes (
  id TEXT PRIMARY KEY NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('import', 'add', 'edit', 'resolve')),
  digest TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  target_id INTEGER,
  prior_revision INTEGER,
  CONSTRAINT current_expense_revision CHECK (
    action IN ('import', 'add') OR (target_id IS NOT NULL AND prior_revision IS NOT NULL)
  )
);

CREATE TABLE expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  dedupe TEXT NOT NULL UNIQUE,
  created_by_change TEXT REFERENCES expense_changes(id)
);

CREATE TABLE reconciliation (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  resolved INTEGER NOT NULL DEFAULT 0 CHECK (resolved IN (0, 1)),
  created_by_change TEXT REFERENCES expense_changes(id)
);

CREATE UNIQUE INDEX open_reconciliation_task ON reconciliation (
  lower(trim(json_extract(payload, '$.merchant'))),
  lower(trim(json_extract(payload, '$.missing')))
) WHERE resolved = 0;
