export const eosStatusUrl = 'https://status.epicgames.com/';
export const eosPath = '/api/games/darts-vs-squirts/eos';
export const eosServices = {
  authentication: 'Game sign-in',
  lobbies: 'Lobbies',
  p2p: 'Peer-to-peer'
} as const;

export const eosStates = {
  operational: ['Operational', 'positive'],
  degraded_performance: ['Degraded', 'warning'],
  partial_outage: ['Partial outage', 'danger'],
  major_outage: ['Major outage', 'danger'],
  under_maintenance: ['Maintenance', 'info'],
  unknown: ['Unknown', '']
} as const;

export type EosService = keyof typeof eosServices;
export type EosState = keyof typeof eosStates;
export interface EosStatus {
  schemaVersion: 1;
  checkedAt: string;
  components: Record<EosService, EosState>;
}
