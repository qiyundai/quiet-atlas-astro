import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { run } from './wishlist-notify.mjs';

const demo = ['demo', 'https://quietatlas.io/games/trashy-stryeet/'];
const release = ['release', 'https://quietatlas.io/games/trashy-stryeet/'];

function setup(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(readFileSync(new URL('../db/wishlist.sql', import.meta.url), 'utf8'));
  db.exec(`INSERT INTO wishlist (email, requested_at, consent_text, source, confirm_hash, confirmed_at, unsubscribe_token)
    VALUES ('pending@example.org', 100, 'consent', 'site', 'hash', NULL, 'pending'),
           ('yes@example.org', 100, 'consent', 'site', NULL, 123, 'optin')`);
  const sent = [], logs = [], sql = [];
  const env = {
    CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), WISHLIST_DB_ID: 'b'.repeat(36), CLOUDFLARE_API_TOKEN: 'cf_test_key',
    RESEND_FROM_EMAIL: 'wishlist@quietatlas.io', RESEND_API_KEY: 'resend_test_key',
  };
  const options = {
    env, log: line => logs.push(line), delay: async () => {},
    async request(url, init) {
      const body = JSON.parse(init.body);
      if (url === 'https://api.resend.com/emails') {
        sent.push({ ...body, id: init.headers['Idempotency-Key'] });
        return Response.json({ id: 'accepted' });
      }
      assert.equal(url, 'https://api.cloudflare.com/client/v4/accounts/' + env.CLOUDFLARE_ACCOUNT_ID + '/d1/database/' + env.WISHLIST_DB_ID + '/query');
      sql.push(body.sql);
      const results = db.prepare(body.sql).all(...body.params);
      return Response.json({ success: true, result: [{ success: true, results }] });
    },
  };
  return { db, sent, logs, sql, options, issue: args => run(args, options) };
}

test('preview is read-only and rejects preview URLs, unrelated hosts and typos', async t => {
  const { issue, sql, sent, logs } = setup(t);
  await issue(demo);
  assert.match(logs.join(' '), /Eligible: 1/);
  for (const args of [[...demo, '--send-now'], ['demo', demo[1] + '?sandboxPreview=private', '--send'], ['release', 'https://quietatlas.io.bad.example/games/trashy-stryeet/', '--send']]) {
    await assert.rejects(issue(args));
  }
  assert.equal(sql.length, 1);
  assert.match(sql[0], /^SELECT count/);
  assert.equal(sent.length, 0);
});

test('both milestones are independent, only confirmed subscribers receive them once, no private logs', async t => {
  const { issue, sent, logs } = setup(t);
  for (const args of [demo, demo, release, release]) await issue([...args, '--send']);
  assert.equal(sent.length, 2);
  assert.notEqual(sent[0].id, sent[1].id);
  for (const mail of sent) {
    assert.deepEqual(mail.to, ['yes@example.org']);
    assert.match(mail.text, /Kelowna/);
    assert.ok(mail.text.includes('Unsubscribe: https://quietatlas.io/api/wishlist/unsubscribe?token=optin'));
    assert.equal(mail.headers['List-Unsubscribe'], '<https://quietatlas.io/api/wishlist/unsubscribe?token=optin>');
    assert.equal(mail.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  }
  assert.doesNotMatch(logs.join('\n'), /@example|optin|test_key/);
});

test('rechecks opt-in immediately before send', async t => {
  const { issue, db, options, sent } = setup(t);
  const request = options.request;
  options.request = async (...args) => {
    const result = await request(...args);
    if (JSON.parse(args[1].body).sql?.startsWith('SELECT rowid')) db.exec("DELETE FROM wishlist WHERE unsubscribe_token = 'optin'");
    return result;
  };
  await issue([...demo, '--send']);
  assert.equal(sent.length, 0);
});

test('uncertain delivery reuses the same key and older interruptions are held', async t => {
  const { issue, db, options, sent } = setup(t);
  const request = options.request;
  options.request = async (...args) => JSON.parse(args[1].body).sql?.startsWith('UPDATE wishlist')
    ? new Response('', {status: 503}) : request(...args);
  await assert.rejects(issue([...demo, '--send']), /503/);
  await assert.rejects(issue([...demo, '--send']), /503/);
  assert.equal(sent[0].id, sent[1].id);
  db.exec('UPDATE wishlist_dispatch SET started_at = unixepoch() - 86400');
  await assert.rejects(issue([...demo, '--send']), /older/);
  assert.equal(sent.length, 2);
});
