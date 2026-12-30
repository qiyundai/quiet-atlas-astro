import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { POST as signup } from '../src/pages/api/wishlist.ts';
import { GET, POST } from '../src/pages/api/wishlist/[action].ts';
import { consentText, mailingAddress, wishlistUrl } from '../src/wishlist/config.ts';
import { origin, expiry, digest } from '../src/wishlist/wishlist.ts';

function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(readFileSync(new URL('../db/wishlist.sql', import.meta.url), 'utf8'));
  const binding = {
    prepare(query) {
      const stmt = db.prepare(query);
      return {bind(...args) {
        return {first: () => stmt.get(...args) ?? null, run: () => stmt.run(...args)};
      }};
    },
    batch: statements => statements.map(s => s.run()),
  };
  const env = {TRASHY_WISHLIST: binding, RESEND_API_KEY: 're_mock', RESEND_FROM_EMAIL: 'hello@quietatlas.io'};
  const locals = {runtime: {env}};
  const sent = [];
  const mail = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.resend.com/emails');
    sent.push(JSON.parse(options.body));
    return Response.json({id: 'test'});
  });
  const submit = (fields = {}, headers = {}, site = origin) => signup({
    locals,
    request: new Request(site + '/api/wishlist', {
      method:'POST',
      headers: {Origin: site, Accept:'application/json', 'CF-Connecting-IP':'192.0.2.8', ...headers},
      body: new URLSearchParams({email:' Fan+Test@Example.com ', consent:'yes', website:'', ...fields}),
    }),
  });
  const visit = (href, method = GET) => {
    const url = new URL(href);
    return method({locals, params:{action:url.pathname.split('/').pop()}, url});
  };
  const row = () => db.prepare('SELECT * FROM wishlist').get();
  const links = (idx = 0) => sent[idx].text.match(/https:\/\/quietatlas\.io\/api\/wishlist\/[^\s]+/g);
  return {env, db, mail, sent, submit, visit, row, links};
}

test('only the email owner can opt in, and previews, replays and duplicates are safe', async t => {
  const {submit, row, sent, visit, links} = fixture(t);
  const response = await submit();
  assert.equal(response.status, 200);
  const msg = await response.json();
  assert.equal(msg.ok, true);
  const [confirm, stop] = links();
  const token = new URL(confirm).searchParams.get('token');
  assert.equal(row().email, 'fan+test@example.com');
  assert.equal(row().consent_text, consentText);
  assert.equal(row().source, wishlistUrl);
  assert.equal(row().confirm_hash, await digest(token));
  assert.ok(sent[0].text.includes(mailingAddress) && sent[0].html.includes(mailingAddress));
  assert.ok(sent[0].html.includes(confirm) && sent[0].html.includes(stop));
  assert.equal(sent[0].headers['List-Unsubscribe'], '<' + stop + '>');
  const preview = await visit(confirm);
  assert.match(preview.headers.get('cache-control'), /no-store/);
  assert.match(await preview.text(), /Confirm my email/);
  assert.equal(row().confirmed_at, null);
  assert.equal((await visit(confirm, POST)).status, 200);
  assert.ok(row().confirmed_at && !row().demo_sent_at && !row().release_sent_at);
  assert.equal((await visit(confirm, POST)).status, 400);
  assert.deepEqual(await (await submit({email:'fan+test@example.com'})).json(), msg);
  assert.equal(sent.length, 1);
  assert.match(await (await visit(stop)).text(), /Unsubscribe/);
  assert.ok(row().confirmed_at);
  assert.equal((await visit(stop, POST)).status, 200);
  assert.equal(row(), undefined);
  assert.equal((await visit(stop, POST)).status, 200);
  await submit();
  assert.equal(row().confirmed_at, null);
  assert.notEqual(links(1)[1], stop);
  await visit(stop, POST);
  assert.ok(row());
});

test('requires consent, valid form data and own site, silently ignores honeypot', async t => {
  const {submit, row, sent} = fixture(t);
  for (const email of ['a@b', 'no', 'a..b@b.io', 'a@b.io\nCc: test@a.io', '.a@b.io', 'a@b.io@']) {
    assert.equal((await submit({email})).status, 400);
  }
  assert.equal((await submit({consent:''})).status, 400);
  assert.equal((await submit({}, {Origin:'https://elsewhere.example'})).status, 403);
  assert.equal((await submit({}, {}, 'https://example.pages.dev')).status, 403);
  assert.equal((await submit({}, {'Content-Type':'application/json'})).status, 415);
  assert.equal((await submit({email:'a'.repeat(2049)})).status, 413);
  assert.equal((await submit({website:'bot'})).status, 200);
  assert.equal(row(), undefined);
  assert.equal(sent.length, 0);
  const response = await submit({}, {Accept:'text/html'}, 'https://www.quietatlas.io');
  assert.match(await response.text(), /Check your inbox/);
  assert.equal(sent.length, 1);
});

test('resends rotate confirmation links and pending signups expire after 48 hours', async t => {
  const {submit, row, sent, visit, links, db} = fixture(t);
  await submit();
  await submit();
  assert.equal(sent.length, 1);
  db.exec('UPDATE wishlist SET requested_at = requested_at - 901');
  await submit();
  assert.equal(sent.length, 2);
  assert.equal((await visit(links()[0], POST)).status, 400);
  db.exec('UPDATE wishlist SET requested_at = requested_at - ' + expiry);
  assert.equal((await visit(links(1)[0], POST)).status, 400);
  assert.equal(row().confirmed_at, null);
  db.exec('UPDATE wishlist SET requested_at = requested_at - 1');
  await submit({email:'another@example.org'});
  assert.equal(row().email, 'another@example.org');
  assert.equal((await visit(origin + '/api/wishlist/unsubscribe?token=wrong', POST)).status, 400);
  assert.equal((await visit(origin + '/api/wishlist/nope', POST)).status, 404);
  assert.ok(row());
});

test('missing configuration or rejected email does not leave an unusable signup', async t => {
  const {env, submit, mail, row, sent} = fixture(t);
  env.RESEND_FROM_EMAIL = 'onboarding@resend.dev';
  assert.equal((await submit()).status, 503);
  env.RESEND_FROM_EMAIL = 'hello@quietatlas.io';
  mail.mock.mockImplementationOnce(async () => Response.json({name:'validation_error', message:'mock rejection'}, {status:422}));
  assert.equal((await submit()).status, 503);
  assert.equal(row(), undefined);
  assert.equal((await submit()).status, 200);
  assert.equal(sent.length, 1);
});

test('address and network limits cap outbound confirmations', async t => {
  const {submit, sent, db} = fixture(t);
  t.mock.method(Date, 'now', () => 1750000000000);
  for (let i = 0; i < 10; i++) {
    assert.equal((await submit()).status, 200);
    db.exec('UPDATE wishlist SET requested_at = requested_at - 901');
  }
  assert.equal(sent.length, 4);
  assert.equal((await submit({email:'other@example.org'})).status, 429);
});
