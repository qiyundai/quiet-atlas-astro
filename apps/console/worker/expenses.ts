import type { ConsoleActor } from '../shared/contracts';
import {
  expenseKey, maxChangeBytes, maxTableRows as maxRows, parseChange, parseStoredExpense, parseStoredTask, type Change, type Ledger
} from '../shared/expenses';
import { boundedJson } from './services';

const retryIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

interface StoredRow {
  id: number;
  revision: number;
  payload: string;
}

function records<T>(rows: StoredRow[], parse: (input: unknown) => T) {
  if (rows.length > maxRows) throw Error();
  return rows.map(({ id, revision, payload }) => {
    if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(revision) || revision < 1) throw Error();
    return { ...parse(JSON.parse(payload)), row: id, revision };
  });
}

async function readLedger(db: D1Database): Promise<Ledger> {
  const [expenses, tasks] = await db.batch<StoredRow>([
    db.prepare('SELECT id, revision, payload FROM expenses ORDER BY id DESC LIMIT ?').bind(maxRows + 1),
    db.prepare('SELECT id, revision, payload FROM reconciliation WHERE resolved = 0 ORDER BY id LIMIT ?').bind(maxRows + 1)
  ]);
  return {
    schemaVersion: 1,
    syncedAt: new Date().toISOString(),
    expenses: records(expenses.results, parseStoredExpense),
    reconciliation: records(tasks.results, parseStoredTask)
  };
}

async function changeDigest(change: Change) {
  const data = new TextEncoder().encode(JSON.stringify(change));
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

function statements(db: D1Database, actor: ConsoleActor, key: string, digest: string, change: Change) {
  const audit = [key, actor.subject, change.action, digest];
  if (change.action === 'add') {
    const expense = db.prepare('INSERT INTO expenses (payload, dedupe, created_by_change) VALUES (?, ?, ?)');
    const task = db.prepare('INSERT INTO reconciliation (payload, created_by_change) VALUES (?, ?)');
    return [
      db.prepare('INSERT INTO expense_changes (id, actor, action, digest) VALUES (?, ?, ?, ?)').bind(...audit),
      ...change.expenses.map(row => expense.bind(JSON.stringify(row), expenseKey(row), key)),
      ...change.reconciliation.map(row => task.bind(JSON.stringify(row), key))
    ];
  }

  const currentRevision = change.action === 'edit'
    ? 'SELECT revision FROM expenses WHERE id = ? AND revision = ?'
    : 'SELECT revision FROM reconciliation WHERE id = ? AND revision = ? AND resolved = 0';
  const entry = db.prepare(
    'INSERT INTO expense_changes (id, actor, action, digest, target_id, prior_revision) ' +
    'VALUES (?, ?, ?, ?, ?, (' + currentRevision + '))'
  ).bind(...audit, change.row, change.row, change.revision);
  const update = change.action === 'edit'
    ? db.prepare('UPDATE expenses SET payload = ?, dedupe = ?, revision = revision + 1 WHERE id = ? AND revision = ?')
      .bind(JSON.stringify(change.expense), expenseKey(change.expense), change.row, change.revision)
    : db.prepare('UPDATE reconciliation SET resolved = 1, revision = revision + 1 WHERE id = ? AND revision = ? AND resolved = 0')
      .bind(change.row, change.revision);
  return [entry, update];
}

function failure(status: number, error: string) {
  return Response.json({ error }, { status });
}

async function save(db: D1Database, actor: ConsoleActor, key: string, change: Change) {
  const digest = await changeDigest(change);
  try {
    await db.batch(statements(db, actor, key, digest, change));
  } catch (error) {
    const prior = await db.prepare('SELECT actor, digest FROM expense_changes WHERE id = ?')
      .bind(key).first<{ actor: string; digest: string }>();
    if (prior) {
      if (prior.actor !== actor.subject || prior.digest !== digest) return failure(409, 'idempotency_conflict');
    } else {
      if (/current_expense_revision|expenses\.dedupe|open_reconciliation_task/.test(String(error))) return failure(409, 'expense_conflict');
      throw error;
    }
  }
  return Response.json({ ok: true });
}

async function writeLedger(request: Request, db: D1Database, actor: ConsoleActor, origin: string) {
  const site = request.headers.get('Sec-Fetch-Site');
  if (request.headers.get('Origin') !== origin || (site && site !== 'same-origin')) return failure(403, 'same_origin_required');
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return failure(415, 'json_required');
  }
  const key = request.headers.get('Idempotency-Key')?.toLowerCase();
  if (!key || !retryIdPattern.test(key)) return failure(400, 'retry_key_required');
  if (Number(request.headers.get('Content-Length')) > maxChangeBytes) return failure(413, 'command_too_large');
  let change: Change;
  try {
    change = parseChange(await boundedJson(new Response(request.body), maxChangeBytes));
  } catch {
    return failure(400, 'invalid_change');
  }
  return save(db, actor, key, change);
}

export async function expensesApi(request: Request, env: Cloudflare.Env, actor: ConsoleActor): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== '/api/expenses') return null;
  if (url.search) return failure(400, 'invalid_query');
  if (request.method !== 'GET' && request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, POST' } });
  }
  try {
    if (env.ENVIRONMENT !== 'production' || !env.EXPENSES) throw Error();
    if (request.method === 'POST') return await writeLedger(request, env.EXPENSES, actor, url.origin);
    return Response.json(await readLedger(env.EXPENSES));
  } catch {
    return failure(503, 'expenses_unavailable');
  }
}
