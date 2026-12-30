import type { APIRoute } from 'astro';
import { digest, environment, expiry, now } from '../../../wishlist/wishlist.ts';
import { confirmPage, page, stopPage } from '../../../wishlist/reply.ts';

export const prerender = false;
const invalid = (action?: string) => page(400, 'This link is no longer active', action === 'unsubscribe'
  ? 'Use the full unsubscribe link from your email or contact us below to leave the list.'
  : 'If you haven’t already confirmed your email, request a new link from the game page.');
const offline = () => page(503, 'Please try again', 'We couldn’t save your choice. Please try your link again in a few minutes or contact us below.');

function readToken(url: URL, action?: string) {
  if (action !== 'confirm' && action !== 'unsubscribe') return new Response(null, {status:404});
  const token = url.searchParams.get('token') ?? '';
  return /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(token) ? token : invalid(action);
}

export const GET: APIRoute = ({params, url}) => {
  const token = readToken(url, params.action);
  if (token instanceof Response) return token;
  return params.action === 'confirm' ? confirmPage() : stopPage();
};

export const POST: APIRoute = async ({params, url, locals}) => {
  const token = readToken(url, params.action);
  if (token instanceof Response) return token;
  const db = environment(locals).TRASHY_WISHLIST;
  if (!db) return offline();
  try {
    if (params.action === 'unsubscribe') {
      await db.prepare('DELETE FROM wishlist WHERE unsubscribe_token = ?').bind(token).run();
      return page(200, 'You’re off the list', 'We won’t send you any more Trashy StrYEET wishlist emails.');
    }
    const at = now();
    const confirmed = await db.prepare(`UPDATE wishlist SET confirm_hash = NULL, confirmed_at = ?
      WHERE confirm_hash = ? AND confirmed_at IS NULL AND requested_at > ?
      RETURNING confirmed_at`).bind(at, await digest(token), at - expiry).first();
    return confirmed
      ? page(200, 'You’re on the wishlist!', 'We’ll email you when the demo is ready to play and when the full game comes out.')
      : invalid();
  } catch {
    console.error('Wishlist preference update unavailable');
    return offline();
  }
};
