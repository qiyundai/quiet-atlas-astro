import type { BulletWellReport } from '../shared/contracts';
import { boundedJson } from './services';

const windows = ['7', '30', '90'];
const keyFormat = /^(open|new|(run|end|controls|shop):[a-z-]{1,16}|(score|time|biome|back):\d{1,3})$/;
const osFormat = /^(android|ios|windows|macos|linux|web)(-demo)?$/;

function date(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value) || !Number.isFinite(Date.parse(value))) throw Error();
  return value;
}

function count(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) throw Error();
  return value as number;
}

function text(value: unknown, format: RegExp): string {
  if (typeof value !== 'string' || !format.test(value)) throw Error();
  return value;
}

function rows(value: unknown, most: number): Record<string, unknown>[] {
  if (!Array.isArray(value) || value.length > most) throw Error();
  return value;
}

function report(data: unknown, days: number): BulletWellReport {
  const raw = data as Record<string, unknown>;
  if (raw?.version !== 1 || raw.days !== days || typeof raw.checkedAt !== 'string' || !Number.isFinite(Date.parse(raw.checkedAt))) throw Error();
  return {
    schemaVersion: 1, resourceId: 'bullet-well', days, since: date(raw.since), checkedAt: raw.checkedAt,
    daily: rows(raw.daily, days + 1).map(row => ({ day: date(row.day), players: count(row.players), runs: count(row.runs) })),
    counts: Object.fromEntries(rows(raw.counts, 64).map(row => [text(row.key, keyFormat), count(row.n)])),
    platforms: rows(raw.platforms, 12).map(row => ({ name: text(row.os, osFormat), players: count(row.n) })),
    builds: rows(raw.builds, 10).map(row => ({ name: text(row.app, /^\d{1,2}\.\d{1,3}\.\d{1,3}$/), players: count(row.n) })),
    cohorts: rows(raw.cohorts, 3).map(row => ({ back: count(row.back), players: count(row.players), returned: count(row.returned) }))
  };
}

export async function bulletWellApi(request: Request, env: Cloudflare.Env): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== '/api/games/bullet-well') return null;
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
  const days = url.searchParams.get('days') ?? '';
  if (url.search !== `?days=${days}` || !windows.includes(days)) return new Response(null, { status: 400 });
  try {
    if (!env.BULLET_WELL_COUNTS) throw Error();
    const response = await env.BULLET_WELL_COUNTS.fetch(`https://console-service.internal/summary?days=${days}`, {
      signal: AbortSignal.timeout(3000)
    });
    if (!response.ok) { await response.body?.cancel(); throw Error(); }
    return Response.json(report(await boundedJson(response, 49152), Number(days)));
  } catch {
    return Response.json({ error: 'play_counts_unavailable' }, { status: 503 });
  }
}
