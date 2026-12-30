import { maxChangeBytes } from '../../../shared/expenses';
import { READ_TIMEOUT_MS } from '../../lib/read';

export const proposalsPath = '/api/expenses/proposals';
export const connectionsPath = '/api/expenses/connections';

export function expenseWriter() {
  let last: { path: string; body: string; key: string } | undefined;
  return async (path: '/api/expenses' | typeof proposalsPath | typeof connectionsPath | '/submit', command: unknown) => {
    const body = JSON.stringify(command);
    if (new TextEncoder().encode(body).length > maxChangeBytes) throw Error('Split these entries into smaller batches.');
    if (last?.body !== body || last.path !== path) last = { path, body, key: crypto.randomUUID() };
    const response = await fetch(path, {
      method: 'POST', body, mode: 'same-origin', cache: 'no-store', redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': last.key },
      signal: AbortSignal.timeout(READ_TIMEOUT_MS)
    }).catch(() => { throw Error('Could not confirm the save. Retry to check it safely.'); });
    if (response.status === 409 && path === connectionsPath) throw Error('The connection changed or the code expired. Reload and verify access.');
    if (response.status === 409) throw Error('This entry already exists or changed. Reload before editing it.');
    if (response.status === 403 && path === '/submit') throw Error('This browser needs pairing. Ask the owner to reconnect it.');
    if (response.status === 429) throw Error('Submission limit reached. Wait and retry, or ask the owner to review pending items.');
    const result = response.ok && response.headers.get('content-type')?.includes('application/json')
      ? await response.json().catch(() => null) : null;
    if (!result || typeof result !== 'object' || !('ok' in result) || result.ok !== true) {
      if (path === '/submit') throw Error('Could not confirm submission. Retry this batch or check the connection.');
      throw Error('Could not confirm the save. Check your owner session and retry.');
    }
    last = undefined;
    return result;
  };
}
