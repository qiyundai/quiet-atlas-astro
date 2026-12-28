export const READ_TIMEOUT_MS = 15_000;

export async function readJson<T>(path: `/api/${string}`, signal?: AbortSignal): Promise<T> {
  const timeout = AbortSignal.timeout(READ_TIMEOUT_MS);
  const response = await fetch(path, {
    cache: 'no-store',
    mode: 'same-origin',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout
  }).catch(() => { throw Error('Could not reach the console. Refresh to try again.'); });
  if (response.status === 401 || response.status === 403)
    throw Error('Your owner session expired. Reload to sign in.');
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json'))
    throw Error('Data is unavailable. Refresh to try again.');
  return (response.json() as Promise<T>).catch(() => { throw Error('The console received an invalid response.'); });
}
