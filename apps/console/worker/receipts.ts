import type { ExpenseInbox } from './connections';
import { connectionSeconds, receiptOrigin } from '../shared/connections';
import { expenseRequest, failure } from './expense-request';

interface Intake {
  ASSETS: Fetcher;
  INBOX: Service<ExpenseInbox>;
  LIMIT: RateLimit;
}

const cookieName = '__Host-expense-intake';
const setupPaths = new Set(['/pair', '/status']);
const contentPolicy = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

function deviceCookie(request: Request) {
  const cookies = request.headers.get('Cookie')?.split(';').map(value => value.trim()) ?? [];
  const value = cookies.find(item => item.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
  return value && /^\d{10}\.[a-f0-9]{64}$/.test(value) ? value : undefined;
}

function issue() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Math.floor(Date.now() / 1000) + '.' + Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
}

async function route(request: Request, env: Intake) {
  const { origin, pathname, search } = new URL(request.url);
  if (origin !== receiptOrigin || search) return failure(404, 'not_found');
  if (pathname !== '/submit' && !setupPaths.has(pathname)) {
    if (!['GET', 'HEAD'].includes(request.method)) return failure(404, 'not_found');
    return env.ASSETS.fetch(new Request(request.url, { method: request.method }));
  }
  if (request.method !== 'POST') return failure(405, 'post_required');
  if (request.headers.get('Origin') !== receiptOrigin || request.headers.get('Sec-Fetch-Site') !== 'same-origin')
    return failure(403, 'same_origin_required');
  const limit = await env.LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'unknown' });
  if (!limit.success) return failure(429, 'rate_limited');
  const secret = deviceCookie(request);
  if (setupPaths.has(pathname)) {
    if (Number(request.headers.get('Content-Length')) !== 0 || request.headers.get('X-Receipt-Setup') !== '1')
      return failure(400, 'invalid_setup');
    const device = secret ? await env.INBOX.status(secret) : { state: 'unpaired' };
    if (pathname === '/status' || device.state === 'connected') return Response.json(device);
    const token = issue();
    const response = Response.json(await env.INBOX.status(token));
    response.headers.set('Set-Cookie', cookieName + '=' + token +
      '; Path=/; Secure; SameSite=Strict; HttpOnly; Max-Age=' + connectionSeconds);
    return response;
  }
  if (!secret) return failure(403, 'connection_required');
  const command = await expenseRequest(request);
  if (command instanceof Response) return command;
  return env.INBOX.submit(secret, command.key, command.body);
}

export default {
  async fetch(request: Request, env: Intake) {
    const response = await route(request, env).catch(() => failure(503, 'intake_unavailable'));
    const output = new Response(response.body, response);
    output.headers.set('Cache-Control', 'private, no-store');
    output.headers.set('Content-Security-Policy', contentPolicy);
    output.headers.set('Referrer-Policy', 'no-referrer');
    output.headers.set('X-Frame-Options', 'DENY');
    output.headers.set('X-Content-Type-Options', 'nosniff');
    output.headers.set('Cross-Origin-Resource-Policy', 'same-origin');
    output.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    return output;
  }
} satisfies ExportedHandler<Intake>;
