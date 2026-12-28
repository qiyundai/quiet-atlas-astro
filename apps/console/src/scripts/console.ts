import { readJson } from '../lib/read';
import { refreshEos } from './eos';
import type { ConsoleService, Overview, ServiceStatus } from '../../shared/contracts';

const menu = document.querySelector<HTMLButtonElement>('#menu')!;
const refreshButton = document.querySelector<HTMLButtonElement>('#refresh');
const rows = Array.from(document.querySelectorAll<HTMLElement>('[data-resource]'));
const snapshots = Array.from(document.querySelectorAll<HTMLElement>('[data-snapshot]'));
const time = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' });

function toggleMenu(open: boolean) {
  menu.setAttribute('aria-expanded', String(open));
}
menu.addEventListener('click', () => toggleMenu(menu.getAttribute('aria-expanded') !== 'true'));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    toggleMenu(false);
    menu.focus();
  }
});

function badge(element: HTMLElement, label: string, tone = '') {
  element.textContent = label;
  element.className = ('badge ' + tone).trim();
}

function showStatus(row: HTMLElement, peak: number, service?: ServiceStatus) {
  const status = row.querySelector<HTMLElement>('[data-status]')!;
  const measured = service?.availability === 'reachable';
  if (measured) badge(status, 'Reachable', 'positive');
  else if (service?.availability === 'unavailable') badge(status, 'Check failed', 'warning');
  else badge(status, service ? 'Not connected' : 'Not checked');
  const detail = row.querySelector<HTMLElement>('[data-detail]');
  if (detail) detail.textContent = service?.detail ?? 'No current reading.';
  const meter = row.querySelector('meter');
  const duration = row.querySelector<HTMLElement>('[data-duration]');
  if (!meter || !duration) return;
  const ms = measured ? service.latencyMs : null;
  meter.hidden = ms == null || peak <= 0;
  if (ms != null && peak > 0) {
    meter.max = peak;
    meter.value = ms;
  }
  duration.textContent = ms == null ? '—' : ms.toLocaleString() + ' ms';
}

async function checkServices() {
  const checked = document.getElementById('checked-at')!;
  const summary = document.getElementById('reachability');
  const note = document.getElementById('probe-note');
  if (summary) summary.hidden = true;
  if (note) note.hidden = true;
  checked.textContent = 'Checking availability…';
  for (const row of rows) {
    showStatus(row, 0);
    badge(row.querySelector('[data-status]')!, 'Checking');
  }
  try {
    const data = await readJson<Overview>('/api/overview');
    if (data.schemaVersion !== 1 || !Array.isArray(data.resources)) throw Error('Unsupported status report.');
    const reachable = data.resources.filter(r => r.availability === 'reachable');
    const peak = Math.max(0, ...reachable.map(r => r.latencyMs ?? 0));
    for (const row of rows)
      showStatus(row, peak, data.resources.find(service => service.resourceId === row.dataset.resource));
    checked.textContent = 'Checked at ' + time.format(new Date(data.checkedAt));
    if (summary) {
      const tested = data.resources.filter(r => r.availability !== 'unknown').length;
      summary.hidden = false;
      summary.textContent = tested ? `${reachable.length} of ${tested} reachable` : 'No connected checks';
    }
    if (note) note.hidden = peak <= 0;
  } catch (error) {
    for (const row of rows) showStatus(row, 0);
    checked.textContent = error instanceof Error ? error.message : 'Availability check failed. Try again.';
  }
}

async function loadSnapshot(card: HTMLElement) {
  const id = card.dataset.snapshot!;
  const status = card.querySelector<HTMLElement>('[data-readiness]')!;
  const collected = card.querySelector<HTMLElement>('[data-collected]')!;
  const values = card.querySelectorAll<HTMLElement>('[data-key]');
  values.forEach(value => {
    value.textContent = '—';
    value.removeAttribute('title');
  });
  badge(status, 'Checking');
  collected.textContent = 'Loading game data…';
  try {
    type Summary = Awaited<ReturnType<ConsoleService['getSummary']>>;
    const data = await readJson<Summary>(`/api/games/${id}/summary`);
    if (data.schemaVersion !== 1 || data.resourceId !== id) throw Error();
    const metrics = new Map(data.metrics.map(metric => [metric.key, metric]));
    const collectedAt = new Date(data.collectedAt);
    const stamp = collectedAt.toDateString() === new Date().toDateString()
      ? time.format(collectedAt)
      : collectedAt.toLocaleString();
    values.forEach(value => {
      const metric = metrics.get(value.dataset.key!);
      value.textContent = metric?.value?.toLocaleString() ?? '—';
      value.title = metric ? `${metric.source} · ${metric.window} · ${metric.unit}` : 'Unavailable';
    });
    if (data.readiness === 'ready') badge(status, 'Source ready', 'positive');
    else if (data.readiness === 'degraded') badge(status, 'Degraded', 'warning');
    else badge(status, 'Unknown');
    collected.textContent = 'Collected ' + stamp;
  } catch {
    badge(status, 'Unavailable');
    collected.textContent = 'No current reading. Refresh to retry.';
  }
}

async function refresh() {
  if (!refreshButton || refreshButton.disabled) return;
  refreshButton.disabled = true;
  const label = refreshButton.querySelector('span')!;
  label.textContent = 'Refreshing…';
  await Promise.allSettled([rows.length && checkServices(), refreshEos(), ...snapshots.map(loadSnapshot)]);
  label.textContent = 'Refresh';
  refreshButton.disabled = false;
}

async function session() {
  const environment = document.getElementById('environment')!;
  try {
    const data = await readJson<{ role: string; environment: string }>('/api/session');
    if (data.role !== 'owner' || !['production', 'local'].includes(data.environment)) throw Error();
    if (data.environment === 'local') badge(environment, 'Local preview', 'info');
    else badge(environment, 'Owner verified', 'positive');
  } catch {
    badge(environment, 'Session unavailable', 'warning');
    const error = document.getElementById('connection-error')!;
    error.textContent = 'Your owner session could not be verified. Reload to sign in.';
    error.hidden = false;
  }
}
refreshButton?.addEventListener('click', refresh);
void session();
void refresh();
