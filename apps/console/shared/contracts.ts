/** Versioned, sanitized responses. No player records, credentials or raw logs. */
import type { ResourceId } from './registry';
export type { ResourceId } from './registry';
export type Availability = 'reachable' | 'unavailable' | 'unknown';
export type Migration = 'linked' | 'planned';
export interface ResourceDefinition {
  id: string;
  name: string;
  kind: 'game' | 'site' | 'app';
  snapshot?: readonly (readonly [key: string, label: string])[];
  audit?: `/api/${string}`;
  description: string;
  migration: Migration;
  legacyAdmin?: string;
  publicUrl?: string;
  capabilities: readonly string[];
}
export interface Resource extends ResourceDefinition {
  id: ResourceId;
  path: string;
}
export interface ServiceStatus {
  resourceId: ResourceId;
  availability: Availability;
  checkedAt: string;
  latencyMs: number | null;
  evidence: 'health-endpoint' | 'public-website' | 'not-connected';
  detail: string;
  monitoring: 'pending';
}
export interface Overview {
  schemaVersion: 1;
  checkedAt: string;
  environment: string;
  resources: ServiceStatus[];
}
/** Future private game service entrypoint; do not pass browser-supplied actors. */
export interface ConsoleActor { subject: string; role: 'owner' }
export interface SummaryRequest {
  schemaVersion: 1;
  resourceId: ResourceId;
  requestId: string;
  actor: ConsoleActor;
  environment?: 'production' | 'staging';
}
/** Implement in each owning backend before connecting richer modules. */
export interface ConsoleService {
  getSummary(request: SummaryRequest): Promise<{
    schemaVersion: 1;
    resourceId: ResourceId;
    collectedAt: string;
    readiness: 'ready' | 'degraded' | 'unknown';
    metrics: { key: string; value: number | null; unit: string; window: string; source: string }[];
  }>;
}
export interface AdminAuditEvent {
  schemaVersion: 1;
  requestId: string;
  occurredAt: string;
  resourceId: ResourceId;
  actorSubject: string;
  action: string;
  targetId: string;
  outcome: 'succeeded' | 'rejected' | 'failed';
}
export interface WebsiteAnalytics {
  schemaVersion:1;
  resourceId:'quiet-atlas';
  available:boolean;
  queriedAt:string|null;
  windowStart?:string|null;
  windowEnd?:string|null;
  pageViews?:number|null;
  visits?:number|null;
  metrics?:{key:string;samples:number|null;good:number|null;needsImprovement:number|null;poor:number|null}[];
}
export interface WebsiteReport extends WebsiteAnalytics {
  publication:{available:boolean;commit:string|null;builtAt:string|null};
}

export interface BulletWellReport {
  schemaVersion: 1;
  resourceId: 'bullet-well';
  days: number;
  since: string;
  checkedAt: string;
  daily: { day: string; players: number; runs: number }[];
  counts: Record<string, number>;
  platforms: { name: string; players: number }[];
  builds: { name: string; players: number }[];
  cohorts: { back: number; players: number; returned: number }[];
}
