import type { APIRoute } from 'astro';
import { environment, origin, requestSignup, validEmail } from '../../wishlist/wishlist.ts';
import { result } from '../../wishlist/reply.ts';

export const prerender = false;

const accepted = 'If you’re new to the wishlist, check your inbox for a confirmation link. It expires in 48 hours. Already confirmed? You’re all set.';
const offline = 'We couldn’t send your confirmation email. Please try again later.';

export const POST: APIRoute = async ({request, locals}) => {
  const reply = (status: number, message: string) => result(request, status, message);
  const source = request.headers.get('origin');
  const host = new URL(request.url).origin;
  if (![origin, 'https://www.quietatlas.io'].includes(host) || (source && source !== host)) {
    return reply(403, 'Please sign up on the Quiet Atlas website.');
  }
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
    return reply(415, 'Please use the wishlist form.');
  }
  const tooLong = () => reply(413, 'Please use a shorter address.');
  if (Number(request.headers.get('content-length')) > 2048) return tooLong();
  const reader = request.body?.getReader();
  if (!reader) return reply(400, 'Enter a valid email address.');
  const bytes = new Uint8Array(2048);
  let length = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    if (length + value.length > bytes.length) {
      await reader.cancel();
      return tooLong();
    }
    bytes.set(value, length);
    length += value.length;
  }
  const input = new URLSearchParams(new TextDecoder().decode(bytes.subarray(0, length)));
  if (input.get('website')) return reply(200, accepted);
  const email = input.get('email')?.trim().toLowerCase() ?? '';
  if (!validEmail(email)) return reply(400, 'Enter a valid email address.');
  if (input.get('consent') !== 'yes') return reply(400, 'Tick the box to request the two launch emails.');

  try {
    const state = await requestSignup(environment(locals), email, request.headers.get('cf-connecting-ip') ?? 'unknown');
    if (state === 'unavailable') return reply(503, offline);
    if (state === 'busy') return reply(429, 'Too many requests. Please try again in ten minutes.');
    return reply(200, accepted);
  } catch {
    console.error('Wishlist signup unavailable');
    return reply(503, offline);
  }
};
