import { createHash } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { senderName, mailingAddress, contactUrl } from '../src/wishlist/config.ts';

class DispatchError extends Error {}

function announcement(stage, link) {
  const valid = /^https:\/\/(?:quietatlas\.io\/games\/trashy-stryeet|quietatlas\.itch\.io\/trashy-stryeet(?:-demo)?|store\.epicgames\.com\/(?:[a-z]{2}(?:-[A-Z]{2})?\/)?p\/trashy-stryeet(?:-[a-z0-9-]+)?)\/?$/;
  if (!['demo', 'release'].includes(stage) || !valid.test(link)) {
    throw new DispatchError('Use demo or release and the public Trashy StrYEET URL on Quiet Atlas, itch.io or Epic. Omit query strings and preview links.');
  }
  const subject = stage === 'demo' ? 'The Trashy StrYEET demo is live' : 'Trashy StrYEET is out now';
  const intro = stage === 'demo'
    ? 'You can play the free Windows demo now. Grab a friend or let Buddy take the other end of the fridge.'
    : 'The full game is here. Between shifts, drive the truck over to the bowling alley. See if you can pick up a friend.';
  return { subject, body: [intro, link, 'Thanks for wishlisting Trashy StrYEET!', senderName + '\n' + mailingAddress + '\n' + contactUrl].join('\n\n') };
}

async function post(request, service, url, key, body, headers = {}) {
  const response = await request(url, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new DispatchError(service + ' returned HTTP ' + response.status + '. Dispatch stopped.');
  return response.json();
}

export async function run(args, { env = process.env, request = fetch, log = console.log, delay = wait } = {}) {
  const [stage, link, flag] = args;
  if (args.length > 3 || (flag !== undefined && flag !== '--send')) {
    throw new DispatchError('Usage: node scripts/wishlist-notify.mjs demo|release HTTPS_GAME_URL [--send]');
  }
  const { subject, body } = announcement(stage, link);
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token, WISHLIST_DB_ID: db,
    RESEND_API_KEY: key, RESEND_FROM_EMAIL: sender } = env;
  if (!account || !db || !token || !/^[a-f0-9]{32}$/i.test(account) || !/^[a-f0-9-]{36}$/i.test(db)) {
    throw new DispatchError('Set CLOUDFLARE_ACCOUNT_ID, WISHLIST_DB_ID and CLOUDFLARE_API_TOKEN.');
  }
  const url = 'https://api.cloudflare.com/client/v4/accounts/' + account + '/d1/database/' + db + '/query';
  async function sql(statement, ...params) {
    const data = await post(request, 'D1', url, token, { sql: statement, params });
    if (!data.success || !data.result?.[0]?.success) throw new DispatchError('D1 query failed. Dispatch stopped.');
    return data.result[0].results;
  }

  const column = stage + '_sent_at';
  const eligible = 'confirmed_at IS NOT NULL AND release_sent_at IS NULL' + (stage === 'demo' ? ' AND demo_sent_at IS NULL' : '');
  const [summary] = await sql('SELECT count(*) AS total, max(rowid) AS last FROM wishlist WHERE ' + eligible);
  log(subject + '\n\n' + body + '\n\nUnsubscribe: [individual link]');
  log('Eligible: ' + summary.total);
  if (flag !== '--send') {
    log('Preview only. Verify the destination is live before adding --send.');
    return;
  }
  if (!key || !/^[a-z0-9._+-]+@quietatlas\.io$/i.test(sender)) {
    throw new DispatchError('Set RESEND_API_KEY and a verified RESEND_FROM_EMAIL at quietatlas.io.');
  }

  await sql('CREATE TABLE IF NOT EXISTS wishlist_dispatch (dispatch_key TEXT PRIMARY KEY, started_at INTEGER NOT NULL)');
  let cursor = 0;
  let accepted = 0;
  let held = 0;
  while (cursor < summary.last) {
    const page = await sql('SELECT rowid AS id, unsubscribe_token FROM wishlist WHERE rowid > ? AND rowid <= ? AND ' +
      eligible + ' ORDER BY rowid LIMIT 50', cursor, summary.last);
    if (!page.length) break;
    for (const row of page) {
      cursor = row.id;
      if (accepted) await delay(1000);
      const id = 'trashy-stryeet-' + stage + '-' + createHash('sha256').update(row.unsubscribe_token).digest('hex');
      // Keep uncertain sends on hold before Resend's 24-hour deduplication window closes.
      await sql('INSERT OR IGNORE INTO wishlist_dispatch VALUES (?, unixepoch())', id);
      const [recipient] = await sql('SELECT email, started_at <= unixepoch() - 82800 AS stale FROM wishlist JOIN wishlist_dispatch ON dispatch_key = ? WHERE unsubscribe_token = ? AND ' + eligible, id, row.unsubscribe_token);
      if (!recipient) continue;
      if (recipient.stale) { held++; continue; }
      const unsub = 'https://quietatlas.io/api/wishlist/unsubscribe?token=' + encodeURIComponent(row.unsubscribe_token);
      const result = await post(request, 'Resend', 'https://api.resend.com/emails', key, {
        from: senderName + ' <' + sender + '>', to: [recipient.email], subject,
        text: body + '\n\nUnsubscribe: ' + unsub,
        headers: { 'List-Unsubscribe': '<' + unsub + '>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      }, { 'Idempotency-Key': id });
      if (!result.id) throw new DispatchError('No acceptance ID from Resend. Dispatch stopped.');
      await sql('UPDATE wishlist SET ' + column + ' = unixepoch() WHERE unsubscribe_token = ? AND ' + eligible, row.unsubscribe_token);
      accepted++;
    }
  }
  log('Accepted: ' + accepted + '. Held for review: ' + held + '.');
  if (held) throw new DispatchError('Check older interrupted deliveries in Resend before any manual retry.');
}

if (import.meta.main) {
  run(process.argv.slice(2)).catch(error => {
    console.error(error instanceof DispatchError ? error.message : 'Dispatch interrupted. Check the service status before retrying.');
    process.exitCode = 1;
  });
}
