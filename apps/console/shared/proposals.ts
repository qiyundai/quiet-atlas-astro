import type { ExpenseData, ReconciliationData } from './expenses';

export type Proposal = {
  id: number;
  submittedAt: string;
  batch: string;
  source: string;
} & (
  | { kind: 'expense'; data: ExpenseData }
  | { kind: 'task'; data: ReconciliationData }
);

export function taskKey(row: Pick<ReconciliationData, 'merchant' | 'missing'>) {
  return JSON.stringify([row.merchant.trim(), row.missing.trim()]).toLowerCase();
}
