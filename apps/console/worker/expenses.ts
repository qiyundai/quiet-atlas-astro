import type { ConsoleActor } from '../shared/contracts';
import {
  expenseKey, maxTableRows as maxRows, parseChange, parseStoredExpense, parseStoredTask, type Change, type Ledger
} from '../shared/expenses';
import { changeDigest, expenseRequest, failure } from './expense-request';
import { readProposals, writeProposals } from './proposals';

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

async function writeLedger(db: D1Database, actor: ConsoleActor, key: string, body: unknown) {
  let change: Change;
  try {
    change = parseChange(body);
  } catch {
    return failure(400, 'invalid_change');
  }
  return save(db, actor, key, change);
}

export async function expensesApi(request: Request, env: Cloudflare.Env, actor: ConsoleActor): Promise<Response | null> {
  const url = new URL(request.url);
  const proposals = url.pathname === '/api/expenses/proposals';
  if (url.pathname !== '/api/expenses' && !proposals) return null;
  if (url.search) return failure(400, 'invalid_query');
  if (request.method !== 'GET' && request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, POST' } });
  }
  try {
    if (env.ENVIRONMENT !== 'production' || !env.EXPENSES) throw Error();
    if (request.method === 'POST') {
      const command = await expenseRequest(request);
      if (command instanceof Response) return command;
      const { key, body } = command;
      if (proposals) return await writeProposals(env.EXPENSES, actor, key, body);
      return await writeLedger(env.EXPENSES, actor, key, body);
    }
    if (proposals) return Response.json(await readProposals(env.EXPENSES));
    return Response.json(await readLedger(env.EXPENSES));
  } catch {
    return failure(503, 'expenses_unavailable');
  }
}
