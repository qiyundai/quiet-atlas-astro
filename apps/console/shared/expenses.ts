export const maxTableRows = 25_000;
const maxCellLength = 4_096;
const centsPerUnit = 100;
const maxCents = Math.floor(Number.MAX_SAFE_INTEGER / maxTableRows);

const fastmail = { source: 'Fastmail', path: /^\/mail(?:\/|$)/i };
const outlook = { source: 'Outlook', path: /^\/(?:mail|owa)(?:\/|$)/i };
const sensitiveParameter = /[?&#](?:(?:access_|id_|refresh_)?token|api_?key|password|signature|redirect(?:_uri)?|continue)=/i;
const evidenceHosts = new Map<string, { source: string; path?: RegExp }>([
  ['mail.google.com', { source: 'Gmail' }],
  ['drive.google.com', { source: 'Google Drive' }],
  ['docs.google.com', { source: 'Google Docs' }],
  ['app.fastmail.com', fastmail],
  ['app.beta.fastmail.com', fastmail],
  ['www.fastmail.com', fastmail],
  ['betaapp.fastmail.com', fastmail],
  ['beta.fastmail.com', fastmail],
  ['outlook.office.com', outlook],
  ['outlook.office365.com', outlook],
  ['outlook.live.com', outlook],
  ['mail.proton.me', { source: 'Proton Mail' }]
]);

export interface LedgerInput {
  syncedAt: string;
  expenses: unknown[][];
  reconciliation: unknown[][];
}

function blank(value: unknown) {
  return value == null || (typeof value === 'string' && !value.trim());
}

function text(value: unknown) {
  if (blank(value)) return '';
  if (typeof value !== 'string' || value.length > maxCellLength) return undefined;
  return value.trim();
}

function required(value: unknown) {
  return text(value) || undefined;
}

function choice<T extends string>(...options: T[]) {
  return (value: unknown) => {
    const label = required(value);
    return options.find(option => option === label);
  };
}

function date(value: unknown) {
  const day = required(value);
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;
  const stamp = new Date(day);
  return Number.isFinite(stamp.getTime()) && stamp.toISOString().startsWith(day) ? day : undefined;
}

function currency(value: unknown) {
  const code = required(value);
  return code && (code === 'Unspecified $' || /^[A-Z]{3}$/.test(code)) ? code : undefined;
}

function money(value: unknown) {
  if (blank(value)) return null;
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const scaled = value * centsPerUnit;
  const cents = Math.round(scaled);
  if (Math.abs(cents) > maxCents || Math.abs(scaled - cents) > Math.abs(scaled) * Number.EPSILON) return undefined;
  return cents;
}

export function evidenceLink(value: unknown) {
  const link = text(value);
  if (!link || !/^https:\/\/[a-z0-9.-]+(?::443)?(?:[/?#]|$)/i.test(link) || /[\s\\\p{Cc}]/u.test(link)) return undefined;
  try {
    const url = new URL(link);
    const host = evidenceHosts.get(url.hostname);
    if (!host || (host.path && !host.path.test(url.pathname)) || url.href.length > maxCellLength) return undefined;
    if (sensitiveParameter.test(decodeURIComponent(url.search + url.hash))) return undefined;
    return { href: url.href, source: host.source };
  } catch {
    return undefined;
  }
}

function evidence(value: unknown) {
  return blank(value) ? '' : evidenceLink(value)?.href;
}

type Columns = Record<string, [string, (value: unknown) => string | number | null | undefined]>;
type SheetRow<T extends Columns> = { row: number } & {
  [K in keyof T]: Exclude<ReturnType<T[K][1]>, undefined>
};

const expenseColumns = {
  date: ['Date / invoice date', date],
  vendor: ['Vendor', required],
  item: ['Item / description', required],
  category: ['Category', required],
  classification: ['Business classification', choice('Business-specific', 'Review allocation', 'Review purpose')],
  status: ['Evidence status', choice('Paid receipt', 'Invoice only', 'Enrollment; receipt needed')],
  currency: ['Receipt currency', currency],
  gross: ['Receipt gross', money],
  gst: ['GST/HST (receipt currency)', money],
  pst: ['PST (receipt currency)', money],
  cad: ['CAD charged (verified)', money],
  gstCad: ['GST/HST CAD (explicit)', money],
  taxDetail: ['Other tax / FX detail', text],
  receiptId: ['Receipt / invoice ID', text],
  evidence: ['Evidence URL', evidence],
  notes: ['Notes / reconciliation', text]
} satisfies Columns;

const reconciliationColumns = {
  priority: ['Priority', choice('High', 'Medium', 'Low')],
  merchant: ['Merchant / area', required],
  missing: ['What is missing', required],
  action: ['Action / notes', text],
  evidence: ['Evidence', evidence]
} satisfies Columns;

export type ExpenseData = Omit<SheetRow<typeof expenseColumns>, 'row'>;
export type ReconciliationData = Omit<SheetRow<typeof reconciliationColumns>, 'row'>;
export type Expense = ExpenseData & { row: number; revision: number };
export type Reconciliation = ReconciliationData & { row: number; revision: number };
export interface Ledger {
  schemaVersion: 1;
  syncedAt: string;
  expenses: Expense[];
  reconciliation: Reconciliation[];
}

function parseTable<T extends Columns>(sheet: string, grid: unknown, columns: T): SheetRow<T>[] {
  if (!Array.isArray(grid) || !grid.length || grid.length > maxTableRows) throw Error(`Invalid ${sheet} row count`);
  const fields = Object.entries(columns);
  const result: SheetRow<T>[] = [];
  for (const [index, cells] of grid.entries()) {
    const row = index + 1;
    if (!Array.isArray(cells) || !cells.slice(fields.length).every(blank)) throw Error(`Invalid ${sheet} row ${row} columns`);
    if (index === 0) {
      fields.forEach(([, [header]], column) => {
        if (cells[column] !== header) throw Error(`Expected ${sheet} row 1 header ${header}`);
      });
      continue;
    }
    if (cells.every(blank)) continue;
    const entries = fields.map(([key, [header, parse]], column) => {
      const value = parse(cells[column]);
      if (value === undefined) throw Error(`Invalid ${sheet} row ${row} field ${header}`);
      return [key, value];
    });
    result.push({ row, ...Object.fromEntries(entries) } as SheetRow<T>);
  }
  return result;
}

export function parseLedger(input: unknown): Ledger {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Invalid ledger');
  const { syncedAt, expenses, reconciliation } = input as Partial<LedgerInput>;
  if (typeof syncedAt !== 'string' || !Number.isFinite(Date.parse(syncedAt))) throw Error('Invalid syncedAt');
  const timestamp = new Date(syncedAt).toISOString();
  if (timestamp !== syncedAt && timestamp.replace('.000Z', 'Z') !== syncedAt) throw Error('Invalid syncedAt');
  const rows = parseTable('Expenses', expenses, expenseColumns);
  const receipts = new Map<string, number>();
  for (const { vendor, receiptId, row } of rows) {
    if (!receiptId) continue;
    const key = JSON.stringify([vendor.toLowerCase(), receiptId.toLowerCase()]);
    const previous = receipts.get(key);
    if (previous) throw Error(`Duplicate Expenses row ${row} vendor and receipt ID from row ${previous}`);
    receipts.set(key, row);
  }
  return {
    schemaVersion: 1,
    syncedAt,
    expenses: rows.map(row => ({ ...row, revision: 1 })),
    reconciliation: parseTable('To reconcile', reconciliation, reconciliationColumns)
      .map(row => ({ ...row, revision: 1 }))
  };
}

export type Change =
  | { action: 'add'; expenses: ExpenseData[]; reconciliation: ReconciliationData[] }
  | { action: 'edit'; row: number; revision: number; expense: ExpenseData }
  | { action: 'resolve'; row: number; revision: number };

export const maxBatchSize = 50;
export const maxChangeBytes = 128 * 1024;

function record(input: unknown, keys: string[]) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Expected a record.');
  if (Object.keys(input).some(key => !keys.includes(key))) throw Error('Unexpected fields. Check the template.');
  return input as Record<string, unknown>;
}

function storedCents(value: unknown) {
  if (value === null) return null;
  if (typeof value === 'number' && Number.isSafeInteger(value) && Math.abs(value) <= maxCents) return value;
}

function values<T extends Columns>(input: unknown, columns: T, stored = false): Omit<SheetRow<T>, 'row'> {
  const data = record(input, Object.keys(columns));
  const pairs = Object.entries(columns).map(([key, [header, parse]]) => {
    const value = stored && parse === money ? storedCents(data[key]) : parse(data[key]);
    if (value === undefined && parse === evidence)
      throw Error('Use a direct HTTPS evidence link from Fastmail, Gmail, Outlook, Proton Mail, Google Drive or Docs. Otherwise leave it blank and describe the source in notes or next action.');
    if (value === undefined) throw Error('Check ' + header + '.');
    return [key, value];
  });
  return Object.fromEntries(pairs) as Omit<SheetRow<T>, 'row'>;
}

export function parseStoredExpense(input: unknown): ExpenseData {
  return values(input, expenseColumns, true);
}

export function parseStoredTask(input: unknown): ReconciliationData {
  return values(input, reconciliationColumns, true);
}

export function expenseKey(row: ExpenseData) {
  const vendor = row.vendor.trim().toLowerCase();
  return JSON.stringify(row.receiptId
    ? [vendor, row.receiptId.trim().toLowerCase()]
    : [vendor, row.date, row.currency, row.gross, row.item.trim().toLowerCase()]);
}

function items<T extends Columns>(input: unknown, columns: T, group: string) {
  if (input === undefined) return [];
  if (!Array.isArray(input) || input.length > maxBatchSize) throw Error('Check the number of entries.');
  return input.map((value, i) => {
    try {
      return values(value, columns);
    } catch (error) {
      throw Error(group + ' ' + (i + 1) + '. ' + (error instanceof Error ? error.message : 'Invalid entry.'));
    }
  });
}

function positiveInteger(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) throw Error('Invalid row or revision.');
  return value;
}

export function parseChange(input: unknown): Change {
  const { action } = record(input, ['action', 'expenses', 'reconciliation', 'row', 'revision', 'expense']);
  if (action === 'add') {
    const batch = record(input, ['action', 'expenses', 'reconciliation']);
    const expenses = items(batch.expenses, expenseColumns, 'Expense');
    const reconciliation = items(batch.reconciliation, reconciliationColumns, 'Task');
    const length = expenses.length + reconciliation.length;
    if (!length || length > maxBatchSize) throw Error('Include 1 to ' + maxBatchSize + ' entries per batch.');
    if (new Set(expenses.map(expenseKey)).size !== expenses.length) throw Error('Duplicate receipts in this batch.');
    const tasks = reconciliation.map(row => JSON.stringify([row.merchant, row.missing]).toLowerCase());
    if (new Set(tasks).size !== tasks.length) throw Error('Duplicate tasks in this batch.');
    return { action, expenses, reconciliation };
  }
  if (action !== 'edit' && action !== 'resolve') throw Error('Unsupported change.');
  const data = record(input, action === 'edit' ? ['action', 'row', 'revision', 'expense'] : ['action', 'row', 'revision']);
  const row = positiveInteger(data.row);
  const revision = positiveInteger(data.revision);
  return action === 'edit'
    ? { action, row, revision, expense: values(data.expense, expenseColumns) }
    : { action, row, revision };
}
