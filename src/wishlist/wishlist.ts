import type { D1Database } from '@cloudflare/workers-types';
import type { AdvancedRuntime } from '@astrojs/cloudflare';
import { Resend } from 'resend';
import { consentText, contactUrl, mailingAddress, senderName, wishlistUrl } from './config.ts';

type Settings = { TRASHY_WISHLIST?: D1Database; RESEND_API_KEY?: string; RESEND_FROM_EMAIL?: string };
export const expiry = 48 * 3600;
export const origin = new URL(wishlistUrl).origin;
export const now = () => Math.floor(Date.now() / 1000);
export function environment(locals: App.Locals): Settings {
  return (locals as Partial<AdvancedRuntime<Settings>>).runtime?.env ?? {};
}

export async function digest(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}

export function validEmail(value: string) {
  const [user, domain, extra] = value.split('@');
  return value.length <= 254 && extra === undefined && !!domain && user.length <= 64 &&
    !user.startsWith('.') && !user.endsWith('.') && !user.includes('..') &&
    /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(user) &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain);
}

async function allow(db: D1Database, key: string, seconds: number, limit: number, at: number) {
  const bucket = await digest(key + ':' + Math.floor(at / seconds));
  const row = await db.prepare(`INSERT INTO wishlist_limits (bucket, expires_at, attempts)
    VALUES (?, ?, 1) ON CONFLICT(bucket) DO UPDATE SET attempts = attempts + 1
    WHERE attempts < ? RETURNING attempts`).bind(bucket, at + seconds, limit).first();
  return !!row;
}

function verificationMessage(from: string, to: string, token: string, stop: string) {
  const confirm = origin + '/api/wishlist/confirm?token=' + token;
  const unsubscribe = origin + '/api/wishlist/unsubscribe?token=' + stop;
  return {
    from: senderName + ' <' + from + '>',
    to,
    subject: 'Confirm your Trashy StrYEET wishlist signup',
    text: `Want to know when you can play Trashy StrYEET?

Confirm your email within 48 hours: ${confirm}

We’ll email you when the demo goes public and when the full game launches. If you didn’t sign up, ignore this message.

Cancel or unsubscribe: ${unsubscribe}
${senderName}
${mailingAddress}
${contactUrl}`,
    html: `<div style="margin:auto;max-width:520px;padding:28px;font:17px/1.55 Arial,sans-serif;color:#142f36">
      <strong>Quiet Atlas</strong>
      <h1 style="font:36px/1.15 Georgia,serif">Want to know when you can play Trashy StrYEET?</h1>
      <p>Confirm your email and we’ll let you know when the demo goes public and when the full game launches.</p>
      <p><a href="${confirm}" style="display:inline-block;background:#142f36;color:#fffaf1;padding:12px 22px;border-radius:25px;text-decoration:none">Confirm my email</a></p>
      <p>This link expires in 48 hours. If you didn’t sign up, you can ignore this email.</p>
      <p style="font-size:14px">${senderName}<br>${mailingAddress}<br>
      <a href="${contactUrl}">Contact us</a> · <a href="${unsubscribe}">Cancel or unsubscribe</a></p></div>`,
    headers: {'List-Unsubscribe': '<' + unsubscribe + '>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'},
  };
}

export async function requestSignup(env: Settings, email: string, ip: string) {
  const {TRASHY_WISHLIST: db, RESEND_API_KEY: key, RESEND_FROM_EMAIL: from} = env;
  if (!db || !key || !from || !/^[^\s<>@]+@quietatlas\.io$/i.test(from)) return 'unavailable';
  const at = now();
  if (!await allow(db, 'ip:' + ip, 600, 10, at)) return 'busy';
  await db.batch([
    db.prepare('DELETE FROM wishlist_limits WHERE expires_at < ?').bind(at),
    db.prepare('DELETE FROM wishlist WHERE confirmed_at IS NULL AND requested_at < ?').bind(at - expiry),
  ]);
  if (!await allow(db, 'address:' + email, 86400, 4, at)) return 'accepted';

  const token = crypto.randomUUID();
  const hash = await digest(token);
  const stop = crypto.randomUUID();
  const row = await db.prepare(`INSERT INTO wishlist
    (email, requested_at, consent_text, source, confirm_hash, unsubscribe_token)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(email) DO UPDATE SET requested_at = excluded.requested_at,
    consent_text = excluded.consent_text, source = excluded.source, confirm_hash = excluded.confirm_hash
    WHERE wishlist.confirmed_at IS NULL AND wishlist.requested_at <= ?
    RETURNING unsubscribe_token`).bind(email, at, consentText, wishlistUrl, hash, stop, at - 900)
    .first<{unsubscribe_token:string}>();
  if (!row) return 'accepted';

  try {
    const {data, error} = await new Resend(key).emails.send(verificationMessage(from, email, token, row.unsubscribe_token));
    if (!error && data?.id) return 'accepted';
    console.error('Wishlist confirmation rejected', error?.name);
  } catch {
    console.error('Wishlist confirmation service unavailable');
  }
  await db.prepare('DELETE FROM wishlist WHERE confirm_hash = ? AND confirmed_at IS NULL').bind(hash).run();
  return 'unavailable';
}
