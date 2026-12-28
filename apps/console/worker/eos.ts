import { eosPath, eosStates, eosStatusUrl, type EosState, type EosStatus } from '../shared/eos';
import { boundedJson } from './services';

const componentFeed = new URL('api/v2/components.json', eosStatusUrl);
const eosGroup = 'zwclljjbtmfs';
const maxFeedBytes = 128 * 1024;
const timeoutMs = 4_000;

interface Component {
  id: string;
  group_id: string;
  status: string;
}

function serviceStates(payload: unknown): EosStatus['components'] {
  if (!payload || typeof payload !== 'object' || !('components' in payload)
      || !Array.isArray(payload.components)) throw Error();
  const components: Component[] = payload.components.filter(row => row?.group_id === eosGroup);
  function state(id: string): EosState {
    const matches = components.filter(component => component.id === id);
    const value = matches.length === 1 ? matches[0].status : null;
    return typeof value === 'string' && Object.hasOwn(eosStates, value) ? value as EosState : 'unknown';
  }
  return {
    authentication: state('r72khk011yj0'),
    lobbies: state('m4xvxnmqdhp5'),
    p2p: state('8t9qmrkcsp44')
  };
}

export async function eosApi(request: Request, env: Cloudflare.Env): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== eosPath) return null;
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
  if (url.search) return new Response(null, { status: 400 });
  try {
    if (env.ENVIRONMENT !== 'production') throw Error();
    const response = await fetch(componentFeed, {
      redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: 'application/json' }
    });
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
      await response.body?.cancel();
      throw Error();
    }
    const components = serviceStates(await boundedJson(response, maxFeedBytes));
    return Response.json({ schemaVersion: 1, checkedAt: new Date().toISOString(), components } satisfies EosStatus);
  } catch {
    return Response.json({ error: 'eos_status_unavailable' }, { status: 503 });
  }
}
