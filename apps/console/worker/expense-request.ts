import { maxChangeBytes } from '../shared/expenses';
import { boundedJson } from './services';

export const retryIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export async function changeDigest(change: unknown) {
  const data = new TextEncoder().encode(JSON.stringify(change));
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function failure(status: number, error: string, message?: string) {
  return Response.json({ error, message }, { status });
}

export async function expenseRequest(request: Request) {
  const site = request.headers.get('Sec-Fetch-Site');
  if (request.headers.get('Origin') !== new URL(request.url).origin || (site && site !== 'same-origin')) {
    return failure(403, 'same_origin_required');
  }
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return failure(415, 'json_required');
  }
  const key = request.headers.get('Idempotency-Key')?.toLowerCase();
  if (!key || !retryIdPattern.test(key)) return failure(400, 'retry_key_required');
  if (Number(request.headers.get('Content-Length')) > maxChangeBytes) return failure(413, 'command_too_large');
  try {
    return { key, body: await boundedJson(new Response(request.body), maxChangeBytes) };
  } catch {
    return failure(400, 'invalid_change');
  }
}
