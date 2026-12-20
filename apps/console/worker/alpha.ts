import { boundedJson } from './services';

const modes = ['solo','split','online','lan'];
const events = ['start','finish','leave','rematch','failure'];
const topics = ['general','controls','online','performance','balance','bug'];

function date(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value) || !Number.isFinite(Date.parse(value))) throw Error();
  return value;
}

function summary(data: unknown) {
  const raw = data as {version: unknown, since: unknown, counts: unknown, notes: unknown};
  if (raw?.version !== 1 || !Array.isArray(raw.counts) || raw.counts.length > 20 ||
      !Array.isArray(raw.notes) || raw.notes.length > 20) throw Error();
  const counts = raw.counts.map(({mode,event,n}) => {
    if (!modes.includes(mode) || !events.includes(event) || !Number.isSafeInteger(n) || n < 1) throw Error();
    return {mode,event,n};
  });
  const notes = raw.notes.map(({day,build,mode,rating,topic,message}) => {
    if (typeof build !== 'string' || !/^\d{1,3}\.\d{1,3}\.\d{1,3}-dev\.\d{1,6}$/.test(build) ||
      ![...modes,'menu'].includes(mode) || ![1,2,3,4].includes(rating) || !topics.includes(topic) ||
      typeof message !== 'string' || message.length > 400) throw Error();
    return {day:date(day),build,mode,rating,topic,message};
  });
  return {since:date(raw.since),counts,notes};
}

export async function alphaApi(request: Request, env: Cloudflare.Env & {DARTS_ALPHA?: Fetcher}): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== '/api/games/darts-vs-squirts/alpha') return null;
  if (request.method !== 'GET') return new Response(null, {status:405, headers:{Allow:'GET'}});
  if (url.search) return new Response(null, {status:400});
  try {
    if (!env.DARTS_ALPHA) throw Error();
    const response = await env.DARTS_ALPHA.fetch('https://console-service.internal/summary', {
      signal: AbortSignal.timeout(3000)
    });
    if (!response.ok) { await response.body?.cancel(); throw Error(); }
    return Response.json(summary(await boundedJson(response, 49152)));
  } catch {
    return Response.json({error:'alpha_unavailable'}, {status:503});
  }
}
