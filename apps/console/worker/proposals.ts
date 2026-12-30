import type { ConsoleActor } from '../shared/contracts';
import {
  expenseKey, maxBatchSize, maxChangeBytes, parseChange, parseStoredExpense, parseStoredTask
} from '../shared/expenses';
import { taskKey, type Proposal } from '../shared/proposals';
import { changeDigest, failure, retryIdPattern } from './expense-request';

const ownerSource = 'Owner browser';

interface StoredProposal {
  id: number;
  submittedAt: string;
  source: string;
  batch: string;
  kind: string;
  payload: string;
  dedupe: string;
}

function proposal(row: StoredProposal): Proposal {
  const { id, submittedAt, batch, source, kind } = row;
  if (!Number.isSafeInteger(id) || id <= 0 || !Number.isFinite(Date.parse(submittedAt))) throw Error();
  const payload = JSON.parse(row.payload);
  if (kind === 'expense') {
    const data = parseStoredExpense(payload);
    if (expenseKey(data) !== row.dedupe) throw Error();
    return { id, submittedAt, batch, source, kind, data };
  }
  if (kind === 'task') {
    const data = parseStoredTask(payload);
    if (taskKey(data) !== row.dedupe) throw Error();
    return { id, submittedAt, batch, source, kind, data };
  }
  throw Error();
}

const selected = 'decision IS NULL AND id IN (SELECT value FROM json_each(?))';

export async function readProposals(db: D1Database, selection?: string) {
  const query = db.prepare(`
    SELECT p.id, p.batch, p.kind, p.payload, p.dedupe, e.created_at AS submittedAt, e.source
    FROM expense_proposals p JOIN proposal_events e ON p.batch = e.id
    WHERE p.decision IS NULL ${selection ? 'AND p.id IN (SELECT value FROM json_each(?))' : ''}
    ORDER BY e.rowid DESC, p.id`);
  const { results } = await (selection ? query.bind(selection) : query).all<StoredProposal>();
  return { pending: results.map(proposal) };
}

interface Audit {
  actor: string;
  key: string;
  digest: string;
  action: 'submit' | 'approve' | 'dismiss';
}

function receipt(requested: number, staged: number) {
  return Response.json({ ok: true, staged, skipped: requested - staged });
}

async function retry(db: D1Database, audit: Audit, error: unknown) {
  const prior = await db.prepare(
    'SELECT digest, action, requested, affected FROM proposal_events WHERE actor = ? AND retry_key = ?'
  ).bind(audit.actor, audit.key).first<{ digest: string; action: string; requested: number; affected: number }>();
  if (prior) {
    if (prior.action !== audit.action || prior.digest !== audit.digest) return failure(409, 'idempotency_conflict');
    return audit.action === 'submit' ? receipt(prior.requested, prior.affected) : Response.json({ ok: true });
  }
  if (/queue_capacity/.test(String(error))) return failure(429, 'queue_full');
  if (/pending_selection|expenses\.dedupe|open_reconciliation_task/.test(String(error))) return failure(409, 'expense_conflict');
  return failure(503, 'expenses_unavailable');
}

function drafts(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.hasOwn(input, 'action')) {
    throw Error('Expected an expense batch without commands.');
  }
  const change = parseChange({ ...input, action: 'add' });
  if (change.action !== 'add') throw Error('Expected additions.');
  return [
    ...change.expenses.map(data => ({ kind: 'expense', dedupe: expenseKey(data), payload: JSON.stringify(data) })),
    ...change.reconciliation.map(data => ({ kind: 'task', dedupe: taskKey(data), payload: JSON.stringify(data) }))
  ];
}

export async function submitProposals(db: D1Database, actor: string, source: string, key: string, batch: unknown) {
  if (!retryIdPattern.test(key)) return failure(400, 'retry_key_required');
  if (new TextEncoder().encode(JSON.stringify(batch)).length > maxChangeBytes) return failure(413, 'command_too_large');
  let entries;
  try {
    entries = drafts(batch);
  } catch (error) {
    return failure(400, 'invalid_batch', error instanceof Error ? error.message : 'Check the expense batch.');
  }
  const id = crypto.randomUUID();
  const digest = await changeDigest({ source, entries });
  try {
    const [, , result] = await db.batch<{ affected: number }>([
      db.prepare(`INSERT INTO proposal_events (id, actor, source, retry_key, action, digest, requested, affected)
        VALUES (?, ?, ?, ?, 'submit', ?, ?, 0)`).bind(id, actor, source, key, digest, entries.length),
      db.prepare(`INSERT INTO expense_proposals (batch, kind, dedupe, payload)
        SELECT ?, json_extract(value, '$.kind'), json_extract(value, '$.dedupe'), json_extract(value, '$.payload')
        FROM json_each(?) WHERE 1
        ON CONFLICT (kind, dedupe) WHERE decision IS NULL DO NOTHING`).bind(id, JSON.stringify(entries)),
      db.prepare(`UPDATE proposal_events SET
        affected = (SELECT count(*) FROM expense_proposals WHERE batch = ?),
        pending_count = (SELECT count(*) FROM expense_proposals WHERE decision IS NULL),
        pending_bytes = (SELECT coalesce(sum(length(CAST(payload AS BLOB))), 0) FROM expense_proposals WHERE decision IS NULL),
        daily_submissions = (SELECT count(*) FROM proposal_events WHERE actor = ? AND action = 'submit'
          AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 day'))
        WHERE id = ? RETURNING affected`).bind(id, actor, id)
    ]);
    return receipt(entries.length, result.results[0].affected);
  } catch (error) {
    return retry(db, { actor, key, action: 'submit', digest }, error).catch(() => failure(503, 'expenses_unavailable'));
  }
}

async function decide(db: D1Database, audit: Audit, ids: number[]) {
  const { action, actor, key, digest } = audit;
  const selection = JSON.stringify(ids);
  const id = crypto.randomUUID();
  const statements = [
    db.prepare(`INSERT INTO proposal_events (id, actor, source, retry_key, action, digest, requested, affected)
      VALUES (?, ?, ?, ?, ?, ?, ?, (SELECT count(*) FROM expense_proposals WHERE ${selected}))`)
      .bind(id, actor, ownerSource, key, action, digest, ids.length, selection)
  ];
  if (action === 'approve') {
    const { pending } = await readProposals(db, selection);
    const ledgerDigest = await changeDigest(pending);
    statements.push(
      db.prepare("INSERT INTO expense_changes (id, actor, action, digest) VALUES (?, ?, 'add', ?)").bind(id, actor, ledgerDigest),
      db.prepare(`INSERT INTO expenses (payload, dedupe, created_by_change)
        SELECT payload, dedupe, ? FROM expense_proposals WHERE kind = 'expense' AND ${selected}`).bind(id, selection),
      db.prepare(`INSERT INTO reconciliation (payload, created_by_change)
        SELECT payload, ? FROM expense_proposals WHERE kind = 'task' AND ${selected}`).bind(id, selection)
    );
  }
  statements.push(db.prepare(`UPDATE expense_proposals SET decision = ?, payload = NULL, dedupe = NULL WHERE ${selected}`)
    .bind(id, selection));
  try {
    await db.batch(statements);
    return Response.json({ ok: true });
  } catch (error) {
    return retry(db, audit, error);
  }
}

export async function writeProposals(db: D1Database, actor: ConsoleActor, key: string, input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || !('action' in input)) return failure(400, 'invalid_change');
  const { action, ...batch } = input;
  if (action === 'submit') return submitProposals(db, actor.subject, ownerSource, key, batch);
  if ((action !== 'approve' && action !== 'dismiss') || Object.keys(batch).length !== 1 || !('ids' in batch)) {
    return failure(400, 'invalid_change');
  }
  const { ids } = batch;
  if (!Array.isArray(ids) || !ids.length || ids.length > maxBatchSize || new Set(ids).size !== ids.length ||
      !ids.every(id => Number.isSafeInteger(id) && id > 0)) return failure(400, 'invalid_selection');
  const digest = await changeDigest({ action, ids });
  return decide(db, { action, actor: actor.subject, key, digest }, ids);
}
