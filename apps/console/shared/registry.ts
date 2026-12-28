import type { Resource, ResourceDefinition } from './contracts';

const catalog = [
  {
    id: 'kings-search', name: 'King’s Search', kind: 'game',
    description: 'Players, characters, campaigns and invitations.',
    migration: 'linked', legacyAdmin: 'https://ks-admin.quietatlas.io',
    capabilities: ['service-reachability', 'private-summary', 'player-administration', 'audited-actions'],
    snapshot: [
      ['totalUsers', 'Accounts'], ['activeCampaigns', 'Active campaigns'], ['activeSlots', 'Active slots']
    ],
    audit: '/api/kings/audit?limit=100'
  },
  {
    id: 'darts-vs-squirts', name: 'Darts vs Squirts', kind: 'game',
    description: 'Opt-in play counts, feedback and Epic Online Services status.',
    migration: 'linked',
    capabilities: ['play-counts', 'player-feedback', 'eos-status']
  },
  {
    id: 'bullet-well', name: 'Bullet Well', kind: 'game',
    description: 'Opt-in play counts, return rates and Daily Well purchases.',
    migration: 'linked', capabilities: ['play-counts']
  },
  {
    id: 'nomadic-hearth', name: 'Nomadic Hearth', kind: 'game',
    description: 'Monitoring and administration are planned.',
    migration: 'planned', capabilities: []
  },
  {
    id: 'lacuna', name: 'Lacuna', kind: 'app',
    description: 'Accounts, mail, encrypted storage and reflection costs.',
    migration: 'linked', capabilities: ['service-reachability', 'operational-summary']
  },
  {
    id: 'quiet-atlas', name: 'Quiet Atlas', kind: 'site',
    description: 'Traffic, browser performance and published build.',
    migration: 'linked', publicUrl: 'https://quietatlas.io',
    capabilities: ['public-reachability', 'website-analytics', 'published-build']
  }
] as const satisfies readonly ResourceDefinition[];

export type ResourceId = typeof catalog[number]['id'];
export const resources: readonly Resource[] = catalog.map(resource => ({
  ...resource, path: `/${resource.kind}s/${resource.id}/`
}));

export function hasProbe(resource: Resource) {
  return resource.migration === 'linked' && resource.capabilities.some(
    capability => capability === 'service-reachability' || capability === 'public-reachability'
  );
}
