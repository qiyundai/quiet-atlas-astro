import { WorkerEntrypoint } from 'cloudflare:workers';
import { connectionNamePattern, connectionSeconds, pairingPattern, pairingSeconds, type PairingStatus } from '../shared/connections';
import { changeDigest, expenseRequest, failure, retryIdPattern } from './expense-request';
import { submitProposals } from './proposals';
import type { ConsoleActor } from '../shared/contracts';

const now = () => Math.floor(Date.now() / 1000);

function validCode(code: string) {
  const match = pairingPattern.exec(code);
  return match && Number(match[1]) <= now() && Number(match[1]) + pairingSeconds > now();
}

async function fingerprint(secret: string) {
  const match = /^(\d{10})\.[0-9a-f]{64}$/.exec(secret);
  if (!match) throw Error();
  return match[1] + '-' + (await changeDigest(secret)).slice(0, 32);
}

async function lookup(db: D1Database, code: string) {
  return db.prepare('SELECT id, name, revoked_at IS NULL AND expires > unixepoch() AS active FROM expense_connections WHERE fingerprint = ?')
    .bind(code).first<{ id: string; name: string; active: number }>();
}

export class ExpenseInbox extends WorkerEntrypoint<Cloudflare.Env> {
  async status(secret: string): Promise<PairingStatus> {
    if (this.env.ENVIRONMENT !== 'production' || !this.env.EXPENSES) throw Error();
    const code = await fingerprint(secret);
    const device = await lookup(this.env.EXPENSES, code);
    if (device?.active) return { state: 'connected' };
    return !device && validCode(code) ? { state: 'waiting', code } : { state: 'unpaired' };
  }

  async submit(secret: string, key: string, batch: unknown) {
    if (this.env.ENVIRONMENT !== 'production' || !this.env.EXPENSES) return failure(503, 'unavailable');
    const db = this.env.EXPENSES;
    const device = await lookup(db, await fingerprint(secret));
    if (!device?.active) return failure(403, 'connection_required');
    return submitProposals(db, 'dot:' + device.id, device.name, key, batch);
  }
}

async function manage(db: D1Database, actor: string, key: string, input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || !('action' in input))
    return failure(400, 'invalid_change');
  if (input.action === 'connect' && Object.keys(input).length === 3 && 'code' in input && 'name' in input) {
    const { code, name } = input;
    if (typeof code !== 'string' || !pairingPattern.test(code) || typeof name !== 'string'
      || !connectionNamePattern.test(name)) return failure(400, 'invalid_pairing');
    if (validCode(code)) {
      await db.prepare(`INSERT INTO expense_connections (id, fingerprint, name, created_by, expires)
        VALUES (?, ?, ?, ?, unixepoch() + ?) ON CONFLICT DO NOTHING`)
        .bind(key, code, name.trim(), actor, connectionSeconds).run();
    }
    const connection = await lookup(db, code);
    if (!connection?.active || connection.id !== key || connection.name !== name.trim()) return failure(409, 'pairing_conflict');
  } else if (input.action === 'revoke' && Object.keys(input).length === 2 && 'id' in input &&
    typeof input.id === 'string' && retryIdPattern.test(input.id)) {
    const result = await db.prepare(`UPDATE expense_connections SET revoked_at = coalesce(revoked_at, unixepoch()),
      revoked_by = ?, revoke_key = ? WHERE id = ? AND (revoked_at IS NULL OR (revoked_by = ? AND revoke_key = ?)) RETURNING id`)
      .bind(actor, key, input.id, actor, key).first();
    if (!result) return failure(409, 'connection_conflict');
  } else return failure(400, 'invalid_change');
  return Response.json({ ok: true });
}

export async function connectionsApi(request: Request, env: Cloudflare.Env, actor: ConsoleActor): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== '/api/expenses/connections') return null;
  if (url.search) return failure(400, 'invalid_query');
  if (env.ENVIRONMENT !== 'production' || !env.EXPENSES) return failure(503, 'unavailable');
  if (request.method === 'GET') {
    const devices = await env.EXPENSES.prepare(`SELECT id, name, expires FROM expense_connections
      WHERE revoked_at IS NULL AND expires > unixepoch() ORDER BY created_at DESC`).all();
    return Response.json({ connections: devices.results });
  }
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'GET, POST' } });
  const change = await expenseRequest(request);
  return change instanceof Response ? change : manage(env.EXPENSES, actor.subject, change.key, change.body);
}
