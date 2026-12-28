import { eosPath, eosStates, type EosService, type EosStatus } from '../../shared/eos';
import { readJson } from '../lib/read';

export async function refreshEos() {
  const panel = document.querySelector<HTMLElement>('[data-eos]');
  if (!panel) return;
  const timestamp = panel.querySelector<HTMLElement>('[data-eos-time]')!;
  const badges = panel.querySelectorAll<HTMLElement>('[data-service]');
  function reset(label: string) {
    badges.forEach(element => {
      element.textContent = label;
      element.className = 'badge';
    });
  }
  reset('Checking');
  timestamp.textContent = 'Checking Epic…';
  try {
    const data = await readJson<EosStatus>(eosPath);
    if (data.schemaVersion !== 1 || !data.components || !Number.isFinite(Date.parse(data.checkedAt))) throw Error();
    badges.forEach(element => {
      const key = element.dataset.service as EosService;
      const [label, tone] = eosStates[data.components[key]] ?? eosStates.unknown;
      element.textContent = label;
      if (tone) element.classList.add(tone);
    });
    timestamp.textContent = 'Checked at ' + new Date(data.checkedAt).toLocaleTimeString();
  } catch {
    reset('Unknown');
    timestamp.textContent = 'Epic status unavailable. Refresh to retry.';
  }
}
