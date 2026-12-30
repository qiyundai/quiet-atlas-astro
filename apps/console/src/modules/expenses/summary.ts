import type { Expense } from '../../../shared/expenses';
import { months } from './format';

const paid = (entry: Expense) => entry.status === 'Paid receipt';
export const matches = {
  'All entries': () => true,
  'Verified CAD': (row: Expense) => paid(row) && row.cad !== null,
  'Business-specific': (row: Expense) => paid(row) && row.cad !== null && row.classification === 'Business-specific',
  'Needs review': (row: Expense) => paid(row) && row.cad !== null && row.classification !== 'Business-specific',
  'Missing CAD': (row: Expense) => paid(row) && row.cad === null,
  'Invoice only': (row: Expense) => row.status === 'Invoice only',
  'Receipt needed': (row: Expense) => row.status === 'Enrollment; receipt needed',
  'Paid receipts': paid
};
export type Filter = keyof typeof matches;
export const filters = Object.keys(matches) as Filter[];

function sum(rows: Expense[], field: 'cad' | 'gstCad' | 'gross') {
  return rows.reduce<number | null>((total, row) =>
    row[field] === null ? total : (total ?? 0) + row[field], null);
}

export function monthOf(row: Expense) {
  return months[Number(row.date.split('-')[1]) - 1];
}

export function summary(rows: Expense[]) {
  const verified = rows.filter(matches['Verified CAD']);
  const direct = verified.filter(matches['Business-specific']);
  const review = verified.filter(matches['Needs review']);
  const tax = rows.filter(row => paid(row) && row.gstCad !== null);
  const categories = [...new Set(verified.map(row => row.category))].map(label => ({
    label, value: sum(verified.filter(row => row.category === label), 'cad')!
  })).sort((a, b) => b.value - a.value);
  return {
    total: sum(verified, 'cad'), count: verified.length,
    direct: sum(direct, 'cad'), directCount: direct.length,
    review: sum(review, 'cad'), reviewCount: review.length,
    gst: sum(tax, 'gstCad'), taxCount: tax.length, categories
  };
}

export function byMonth(rows: Expense[]) {
  const verified = rows.filter(matches['Verified CAD']);
  return months.map(label => ({ label, value: sum(verified.filter(row => monthOf(row) === label), 'cad') }));
}

const excludedGroups = ['Missing CAD', 'Invoice only', 'Receipt needed'] as const;
export function excluded(rows: Expense[]) {
  return excludedGroups.flatMap(filter => {
    const group = rows.filter(matches[filter]);
    return [...new Set(group.map(row => row.currency))].map(currency => {
      const entries = group.filter(row => row.currency === currency);
      return {
        currency, filter, count: entries.length,
        total: entries.some(row => row.gross === null) ? null : sum(entries, 'gross')
      };
    });
  });
}
