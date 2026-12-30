import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { build } from 'esbuild';

let parseLedger;
let parseChange;
let parseStoredExpense;
let parseStoredTask;
let evidenceLink;
before(async () => {
  await mkdir('.test-build', { recursive: true });
  await build({
    entryPoints: ['shared/expenses.ts'], outfile: '.test-build/expense-data.mjs',
    bundle: true, format: 'esm', platform: 'node', target: 'es2022'
  });
  ({ parseLedger, parseChange, parseStoredExpense, parseStoredTask, evidenceLink } =
    await import('../.test-build/expense-data.mjs'));
});

function fixture() {
  return {
    syncedAt: '2028-03-01T12:34:56.000Z',
    expenses: [
      ['Date / invoice date', 'Vendor', 'Item / description', 'Category', 'Business classification',
        'Evidence status', 'Receipt currency', 'Receipt gross', 'GST/HST (receipt currency)',
        'PST (receipt currency)', 'CAD charged (verified)', 'GST/HST CAD (explicit)',
        'Other tax / FX detail', 'Receipt / invoice ID', 'Evidence URL', 'Notes / reconciliation'],
      ['2028-02-29', ' Example Inc ', 'Widget', 'Equipment', 'Business-specific', 'Paid receipt',
        'USD', 7.29, 0.29, 0, 10.01, '', 'Example text', 'ABC-1', 'https://mail.google.com/mail/u/0/#all/example']
    ],
    reconciliation: [
      ['Priority', 'Merchant / area', 'What is missing', 'Action / notes', 'Evidence'],
      [],
      ['High', 'Example Inc', 'Statement', 'Check invoice']
    ]
  };
}

test('Expense import preserves cents, real zeros, evidence and original sheet row numbers', () => {
  const input = fixture();
  const result = parseLedger({ ...input, extra: 'unused' });
  assert.deepEqual(result, {
    schemaVersion: 1, syncedAt: input.syncedAt,
    expenses: [{
      row: 2, revision: 1, date: '2028-02-29', vendor: 'Example Inc', item: 'Widget', category: 'Equipment',
      status: 'Paid receipt', classification: 'Business-specific', currency: 'USD',
      gross: 729, gst: 29, pst: 0, cad: 1001, gstCad: null, taxDetail: 'Example text',
      receiptId: 'ABC-1', evidence: 'https://mail.google.com/mail/u/0/#all/example', notes: ''
    }],
    reconciliation: [{
      row: 3, revision: 1, priority: 'High', merchant: 'Example Inc', missing: 'Statement', action: 'Check invoice', evidence: ''
    }]
  });
});

test('Blank rows, missing amounts, invoices, unverified currency, enrollments and refunds stay distinct', () => {
  const input = fixture();
  input.syncedAt = '2028-03-01T12:34:56Z';
  const base = ['2028-02-27', 'Example Inc', 'Sample plan', 'Services'];
  input.expenses.push([' ', null], [...base, 'Review purpose', 'Invoice only', 'Unspecified $', 20],
    [...base, 'Review allocation', 'Enrollment; receipt needed', 'CAD'],
    [...base, 'Business-specific', 'Paid receipt', 'CAD', -9.95, null, '', -9.95]);
  const { expenses } = parseLedger(input);
  assert.deepEqual(expenses.slice(1).map(r => [r.row, r.status, r.currency, r.gross, r.cad]), [
    [4, 'Invoice only', 'Unspecified $', 2000, null],
    [5, 'Enrollment; receipt needed', 'CAD', null, null],
    [6, 'Paid receipt', 'CAD', -995, -995]
  ]);
  assert.equal(expenses[3].gst, null);
  assert.equal(expenses[3].receiptId, '');
});

test('Vendor and receipt ID duplicates fail without exposing the merchant or ID', () => {
  const input = fixture();
  const second = [...input.expenses[1]];
  second[1] = 'Another vendor';
  input.expenses.push(second);
  assert.equal(parseLedger(input).expenses.length, 2);
  second[1] = 'example inc';
  second[13] = ' abc-1 ';
  assert.throws(() => parseLedger(input), { message: 'Duplicate Expenses row 3 vendor and receipt ID from row 2' });
});

test('Invalid fields report only tab, row and expected field name', () => {
  for (const [column, value] of [
    [0, '2027-02-29'], [0, '02/29/28'], [0, 42], [1, '  '], [2, false], [3, {}],
    [4, 'Unknown'], [5, 'Paid'], [6, 'usd'], [7, '10.00'], [7, 0.004], [8, Infinity],
    [9, NaN], [10, Number.MAX_SAFE_INTEGER], [11, 'private'], [13, ['private']],
    [14, 'http://mail.google.com/mail'], [14, 'https://docs.google.com.example.org/'],
    [14, 'https://user:private@drive.google.com/'], [14, 'https://mail.google.com:444/'],
    [14, 'javascript:alert(1)'], [14, 'https://[invalid'], [15, { private: true }]
  ]) {
    const input = fixture();
    input.expenses[1][column] = value;
    assert.throws(() => parseLedger(input), { message: 'Invalid Expenses row 2 field ' + input.expenses[0][column] });
  }
  const input = fixture();
  input.reconciliation[2][4] = 'https://docs.google.com/document/d/test';
  input.expenses[1][14] = 'https://drive.google.com/file/d/test';
  assert.equal(parseLedger(input).reconciliation[0].evidence, input.reconciliation[2][4]);
  input.reconciliation[2][4] = 'https://example.org/';
  assert.throws(() => parseLedger(input), { message: 'Invalid To reconcile row 3 field Evidence' });
});

test('Direct evidence links keep the message, mailbox query and fragment through review and storage', () => {
  const expense = {
    date: '2028-02-27', vendor: 'Example Inc', item: 'Widget', category: 'Equipment',
    classification: 'Review purpose', status: 'Invoice only', currency: 'USD'
  };
  const task = { priority: 'High', merchant: 'Example Inc', missing: 'Proof of payment' };
  for (const [source, evidence] of [
    ['Fastmail', 'https://app.fastmail.com/mail/All%20mail/example?u=demo#message'],
    ['Fastmail', 'https://app.beta.fastmail.com/mail/Inbox/thread:example'],
    ['Fastmail', 'https://www.fastmail.com/mail/Inbox/example'],
    ['Gmail', 'https://mail.google.com/mail/u/0/#all/example'],
    ['Outlook', 'https://outlook.office.com/mail/inbox/id/example'],
    ['Outlook', 'https://outlook.office365.com/owa/?ItemID=example%3D&viewmodel=ReadMessageItem'],
    ['Outlook', 'https://outlook.live.com/mail/0/inbox/id/example'],
    ['Proton Mail', 'https://mail.proton.me/u/0/inbox/example'],
    ['Google Drive', 'https://drive.google.com/file/d/example'],
    ['Google Docs', 'https://docs.google.com/document/d/example']
  ]) {
    assert.deepEqual(evidenceLink(evidence), { href: evidence, source });
    const batch = parseChange({ action: 'add', expenses: [{ ...expense, evidence }], reconciliation: [{ ...task, evidence }] });
    assert.equal(parseStoredExpense(batch.expenses[0]).evidence, evidence);
    assert.equal(parseStoredTask(batch.reconciliation[0]).evidence, evidence);
    assert.equal(parseChange({ action: 'edit', row: 1, revision: 1, expense: { ...expense, evidence } }).expense.evidence, evidence);
  }
  const description = 'Paper receipt in vendor folder';
  const manual = parseChange({
    action: 'add', expenses: [{ ...expense, notes: description }], reconciliation: [{ ...task, action: description }]
  });
  assert.equal(manual.expenses[0].notes, description);
  assert.equal(manual.reconciliation[0].action, description);
  assert.equal(manual.expenses[0].evidence, '');
  assert.equal(manual.reconciliation[0].evidence, '');
});

test('Untrusted evidence never becomes a clickable link or appears in validation feedback', () => {
  for (const evidence of [
    'http://app.fastmail.com/mail/Inbox/example',
    'https://app.fastmail.com.example.com/mail/Inbox/example',
    'https://arbitrary.fastmail.com/mail/Inbox/example',
    'https://app.fastmail.com@other.example/mail/Inbox/example',
    'https://user:private@app.fastmail.com/mail/Inbox/example',
    'https://app.fastmail.com:8443/mail/Inbox/example',
    'https://app.fastmail.com/login/',
    'https://www.fastmail.com/mail/../example',
    'https://app.fastmail.com/mail/Inbox/example?%74oken=private',
    'https://app.fastmail.com/mail/Inbox/example#access_token=private',
    'https://app.fastmail.com/mail/Inbox/example?redirect=https%3A%2F%2Fother.example',
    'https://app.fastmail.com/mail/Inbox/' + 'é'.repeat(1000),
    'javascript:alert(1)'
  ]) {
    assert.equal(evidenceLink(evidence), undefined);
    const task = { priority: 'Medium', merchant: 'Example', missing: 'Receipt', evidence };
    assert.throws(() => parseChange({ action: 'add', reconciliation: [task] }), error =>
      error.message.includes('direct HTTPS evidence link') && !error.message.includes(evidence));
  }
});

test('The importer requires a UTC sync timestamp and exact headers in each tab', () => {
  for (const value of [null, [], {}]) assert.throws(() => parseLedger(value));
  for (const value of [{ syncedAt: '2028-02-31T00:00:00Z' },
    { syncedAt: 'today' }, { expenses: [] }, { reconciliation: null }]) {
    assert.throws(() => parseLedger({ ...fixture(), ...value }));
  }
  for (const field of ['expenses', 'reconciliation']) {
    const input = fixture();
    const header = input[field][0];
    const first = header[0];
    header.reverse();
    assert.throws(() => parseLedger(input), new RegExp('row 1 header ' + first));
    header.reverse();
    input[field].push(Array(header.length).fill('').concat('extra data'));
    assert.throws(() => parseLedger(input), /columns/);
    input[field].length = 1;
    assert.deepEqual(parseLedger(input)[field], []);
  }
});
