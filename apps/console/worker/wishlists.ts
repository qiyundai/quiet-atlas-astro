import type { ConsoleService } from '../shared/contracts';
import {
  signupCount, wishlistDays, wishlistExpirySeconds, wishlistGames, wishlistPageSize, wishlistWeek,
  type WishlistFilter, type WishlistReport, type WishlistStats
} from '../shared/wishlists';

type WishlistSummary = WishlistStats & Pick<Awaited<ReturnType<ConsoleService['getSummary']>>, 'readiness' | 'metrics'>;
type SubscriberPage = { status: WishlistFilter; page: number };

const daySeconds = 86_400;
const active = '(confirmed_at IS NOT NULL OR requested_at > ?)';
const counts = 'COUNT(confirmed_at) AS confirmed, COUNT(*) - COUNT(confirmed_at) AS pending';

function integer(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw Error();
  return value;
}

function timestamp(value: unknown): string {
  return new Date(integer(value) * 1000).toISOString();
}

function snapshot(stats: WishlistStats): WishlistSummary {
  const source = 'quietatlas.io wishlist';
  const unit = 'signups';
  return {
    ...stats, readiness: 'ready',
    metrics: [
      { key: 'confirmed', value: stats.confirmed, unit, window: 'Current', source },
      { key: 'pending', value: stats.pending, unit, window: 'Current', source },
      { key: 'last7Days', value: signupCount(stats.daily, wishlistWeek), unit, window: 'Last 7 UTC days', source }
    ]
  };
}

async function report(db: D1Database, resourceId: string, list?: SubscriberPage): Promise<WishlistReport | WishlistSummary> {
  const now = Math.floor(Date.now() / 1000);
  const cutoff = now - wishlistExpirySeconds;
  const start = now - now % daySeconds - (wishlistDays - 1) * daySeconds;
  const queries = [
    db.prepare(`SELECT ${counts} FROM wishlist WHERE ${active}`).bind(cutoff),
    db.prepare(`SELECT date(requested_at, 'unixepoch') AS date, ${counts} FROM wishlist
      WHERE ${active} AND requested_at BETWEEN ? AND ? GROUP BY date`).bind(cutoff, start, now)
  ];
  if (list) {
    const filter = list.status === 'confirmed' ? 'AND confirmed_at IS NOT NULL' : list.status === 'pending' ? 'AND confirmed_at IS NULL' : '';
    queries.push(db.prepare(`SELECT email, requested_at, confirmed_at, demo_sent_at, release_sent_at FROM wishlist
      WHERE ${active} ${filter} ORDER BY requested_at DESC, email LIMIT ? OFFSET ?`)
      .bind(cutoff, wishlistPageSize, (list.page - 1) * wishlistPageSize));
  }
  const [summary, trend, records] = await db.batch<Record<string, unknown>>(queries);
  const confirmed = integer(summary.results[0].confirmed);
  const pending = integer(summary.results[0].pending);
  const byDate = new Map(trend.results.map(row => [row.date, row]));
  const daily = Array.from({ length: wishlistDays }, (_, index) => {
    const date = timestamp(start + index * daySeconds).slice(0, 10);
    const row = byDate.get(date);
    return { date, confirmed: row ? integer(row.confirmed) : 0, pending: row ? integer(row.pending) : 0 };
  });
  const stats: WishlistStats = { schemaVersion: 1, resourceId, collectedAt: timestamp(now), confirmed, pending, daily };
  if (!list) return snapshot(stats);
  const { page, status } = list;
  return {
    ...stats, page,
    total: status === 'all' ? confirmed + pending : status === 'confirmed' ? confirmed : pending,
    subscribers: records.results.map(row => {
      if (typeof row.email !== 'string' || !row.email || row.email.length > 254) throw Error();
      return {
        email: row.email, status: row.confirmed_at === null ? 'pending' : 'confirmed',
        requestedAt: timestamp(row.requested_at),
        confirmedAt: row.confirmed_at === null ? null : timestamp(row.confirmed_at),
        demoSentAt: row.demo_sent_at === null ? null : timestamp(row.demo_sent_at),
        releaseSentAt: row.release_sent_at === null ? null : timestamp(row.release_sent_at)
      };
    })
  };
}

export async function wishlistsApi(request: Request, env: Cloudflare.Env): Promise<Response | null> {
  const { pathname, search, searchParams } = new URL(request.url);
  const summary = pathname.startsWith('/api/games/');
  const game = wishlistGames.find(game => pathname === (summary ? `/api/games/${game.id}/summary` : `/api/wishlists/${game.id}`));
  if (!game) return null;
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
  const keys = [...searchParams.keys()];
  const status = searchParams.get('status') ?? 'all';
  const page = searchParams.get('page') ?? '1';
  if ((summary && search) || keys.length !== new Set(keys).size || keys.some(key => key !== 'status' && key !== 'page') ||
      (status !== 'all' && status !== 'confirmed' && status !== 'pending') ||
      !/^[1-9]\d*$/.test(page) || !Number.isSafeInteger(Number(page) * wishlistPageSize)) {
    return Response.json({ error: 'invalid_query' }, { status: 400 });
  }
  try {
    const db = env[game.binding];
    if (env.ENVIRONMENT !== 'production' || !db) throw Error();
    return Response.json(await report(db, game.id, summary ? undefined : { status, page: Number(page) }));
  } catch {
    return Response.json({ error: 'wishlist_unavailable' }, { status: 503 });
  }
}
