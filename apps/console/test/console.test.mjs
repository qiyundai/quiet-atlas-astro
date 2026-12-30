import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';
import { build } from 'esbuild';
import { Miniflare, Log, LogLevel, convertV4MiniflareOptions } from 'miniflare';
import { generateKeyPair, exportJWK, SignJWT, createLocalJWKSet } from 'jose';

let worker, auth, services, website, keys, jwks, keyset;
const instances = [];
const env = { ENVIRONMENT: 'production', ACCESS_TEAM_DOMAIN: 'console-test.cloudflareaccess.com', ACCESS_AUD: 'console-test-audience', OWNER_EMAIL: 'owner@example.com' };
before(async () => {
  await mkdir('.test-build', { recursive: true });
  await Promise.all([
    build({ entryPoints: ['worker/index.ts'], outfile: '.test-build/worker.mjs', bundle: true, format: 'esm', platform: 'browser', target: 'es2022' }),
    build({ entryPoints: ['worker/auth.ts'], outfile: '.test-build/auth.mjs', bundle: true, format: 'esm', platform: 'node', target: 'es2022' }),
    build({ entryPoints: ['worker/services.ts'], outfile: '.test-build/services.mjs', bundle: true, format: 'esm', platform: 'node', target: 'es2022' }),
    build({ entryPoints: ['worker/website.ts'], outfile: '.test-build/website.mjs', bundle: true, format: 'esm', platform: 'node', target: 'es2022' })
  ]);
  worker = await readFile('.test-build/worker.mjs', 'utf8');
  auth = await import('../.test-build/auth.mjs');
  services = await import('../.test-build/services.mjs');
  website = await import('../.test-build/website.mjs');
  keys = await generateKeyPair('RS256');
  const publicJwk = { ...await exportJWK(keys.publicKey), kid: 'console-test', alg: 'RS256', use: 'sig' };
  jwks = { keys: [publicJwk] };
  keyset = createLocalJWKSet(jwks);
});
after(async () => { await Promise.all(instances.map(mf => mf.dispose())); });
async function token(overrides = {}) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ email: env.OWNER_EMAIL, sub: 'verified-owner', iss: `https://${env.ACCESS_TEAM_DOMAIN}`, aud: env.ACCESS_AUD, iat: now, exp: now + 300, ...overrides })
    .setProtectedHeader({ alg: 'RS256', kid: 'console-test' }).sign(keys.privateKey);
}
function runtime(bindings = env, serviceBindings = {}, extraWorkers = [], epicFeed, d1Databases) {
  const mf = new Miniflare(convertV4MiniflareOptions({
    workers: [{ name: 'console-test', modules: true, script: worker, compatibilityDate: '2026-10-08', bindings,
    assets: { directory: './dist', binding: 'ASSETS', run_worker_first: true, routerConfig: { has_user_worker: true } },
    serviceBindings, d1Databases,
    outboundService: async request => {
      if (request.url === `https://${env.ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`) return Response.json(jwks);
      if (request.url === 'https://quietatlas.io/') return new Response(null, { status: 200 });
      if (epicFeed && request.url === 'https://status.epicgames.com/api/v2/components.json') return epicFeed(request);
      if (request.url === 'https://quietatlas.io/build.json') return Response.json({schemaVersion:1,commit:'a'.repeat(40),builtAt:'2026-10-01T12:00:00.000Z',secret:'private-build-secret'});
      throw new Error('Unexpected external request');
    } }, ...extraWorkers],
    log: new Log(LogLevel.ERROR)
  }));
  instances.push(mf);
  return mf;
}

test('signed owner accepted; wrong owner, signature, audience, issuer, expiry and nbf rejected', async () => {
  assert.deepEqual(await auth.verifyOwner(await token(), env, keyset), { subject: 'verified-owner', role: 'owner' });
  for (const overrides of [{ email: 'someone@example.com' }, { aud: 'legacy-admin-audience' }, { iss: 'https://attacker.example' }, { exp: 1 }, { nbf: Math.floor(Date.now() / 1000) + 1000 }, { sub: 'x'.repeat(300) }]) {
    await assert.rejects(auth.verifyOwner(await token(overrides), env, keyset));
  }
  const signed = await token();
  await assert.rejects(auth.verifyOwner(signed.slice(0, -20) + 'a'.repeat(20), env, keyset));
  await assert.rejects(auth.verifyOwner('not-a-jwt', env, keyset));
});

test('local auth exemption is limited to configured local loopback URLs', async () => {
  const local = { ...env, ENVIRONMENT: 'local', ACCESS_AUD: '' };
  for (const host of ['localhost', '127.0.0.1', '[::1]']) assert.equal((await auth.authenticate(new Request(`http://${host}/`), local)).subject, 'local-owner');
  await assert.rejects(auth.authenticate(new Request('https://admin.quietatlas.io/', { headers: { 'X-Forwarded-Host': 'localhost' } }), local));
  await assert.rejects(auth.authenticate(new Request('http://localhost/'), env));
});

test('real Worker and real built assets deny anonymous or forged access on every route', async () => {
  const mf = runtime();
  const files = await readdir('dist', { recursive: true, withFileTypes: true });
  const assets = files.filter(file => file.isFile()).map(file =>
    '/' + relative('dist', join(file.parentPath, file.name)).split(sep).join('/')
  );
  assert.ok(assets.includes('/logo.png'));
  assert.ok(assets.some(path => path.endsWith('.woff2')));
  for (const path of ['/', '/games/kings-search/', '/apps/lacuna/', ...assets, '/api/session', '/api/overview', '/api/sites/quiet-atlas', '/api/apps/lacuna', '/anything']) {
    const response = await mf.dispatchFetch(`https://admin.quietatlas.io${path}`);
    assert.equal(response.status, 401, `${path}: ${response.status === 401 ? '' : await response.clone().text()}`);
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.equal(response.headers.get('x-frame-options'), 'DENY');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.equal((await response.json()).error, 'access_denied');
  }
  const forged = await mf.dispatchFetch('https://quiet-atlas-console.example.workers.dev/', { headers: { 'Cf-Access-Jwt-Assertion': 'forged' } });
  assert.equal(forged.status, 401);
  const wrong = await mf.dispatchFetch('https://admin.quietatlas.io/logo.png', { headers: { 'Cf-Access-Jwt-Assertion': await token({ aud: 'old-dvs-audience' }) } });
  assert.equal(wrong.status, 401);
  const outsider = await mf.dispatchFetch('https://admin.quietatlas.io/', { headers: { 'Cf-Access-Jwt-Assertion': await token({ email: 'outsider@example.com' }) } });
  assert.equal(outsider.status, 403);
});

test('valid owner can load actual pages/assets and APIs without API-to-HTML fallback', async () => {
  const mf = runtime();
  const headers = { 'Cf-Access-Jwt-Assertion': await token() };
  const catalog = await mf.dispatchFetch('https://admin.quietatlas.io/api/resources', { headers });
  const { resources } = await catalog.json();
  const darts = resources.find(resource => resource.id === 'darts-vs-squirts');
  assert.equal(darts.path, '/games/darts-vs-squirts/');
  assert.equal(darts.audit, undefined);
  assert.equal(darts.snapshot, undefined);
  assert.equal(darts.legacyAdmin, undefined);
  const paths = resources.map(resource => resource.path);
  assert.equal(new Set(paths).size, resources.length);
  for (const path of ['/', ...paths, '/infrastructure/', '/activity/', '/expenses/', '/404.html']) {
    const response = await mf.dispatchFetch(`https://admin.quietatlas.io${path}`, { headers });
    assert.equal(response.status, 200, path);
    const html = await response.text();
    assert.match(html, /Quiet Atlas Console/);
    assert.equal(html.match(/<h1\b/g)?.length, 1, path);
    for (const destination of paths) assert.ok(html.includes(`href="${destination}"`), path);
  }
  assert.equal((await mf.dispatchFetch('https://admin.quietatlas.io/logo.png', { headers })).status, 200);
  const session = await mf.dispatchFetch('https://admin.quietatlas.io/api/session', { headers });
  assert.equal((await session.json()).role, 'owner');
  const unknown = await mf.dispatchFetch('https://admin.quietatlas.io/api/forward?url=https://attacker.example', { headers });
  assert.equal(unknown.status, 404);
  assert.match(unknown.headers.get('content-type'), /application\/json/);
  for (const path of ['/', '/api/overview']) assert.equal((await mf.dispatchFetch(`https://admin.quietatlas.io${path}`, { method: 'POST', headers })).status, 405);
});

test('missing production auth config fails closed including assets', async () => {
  const mf = runtime({ ...env, ACCESS_AUD: '' });
  assert.equal((await mf.dispatchFetch('https://admin.quietatlas.io/logo.png')).status, 503);
});

test('Lacuna returns only agreed operational totals and fails closed on missing fields', async () => {
  const summary = {
    checkedAt:'2026-11-23T12:00:00.000Z', healthy:false, lastMaintenance:null,
    paidAccounts:0, syncBytes:0, syncLimitBytes:134217728, signInAttempts:0,
    budgetMicros:2400, budgetLimitMicros:15000000
  };
  let omitMetric = false;
  const mf = runtime(env, {LACUNA_OPS: async request => {
    assert.equal(new URL(request.url).pathname, '/summary');
    return Response.json({...summary, version:1, privateField:'private-test-value', paidAccounts:omitMetric ? undefined : 0});
  }});
  const headers = {'Cf-Access-Jwt-Assertion':await token()};
  const url = 'https://admin.quietatlas.io/api/apps/lacuna';
  const response = await mf.dispatchFetch(url, {headers});
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  assert.deepEqual(await response.json(), { schemaVersion: 1, ...summary });
  omitMetric = true;
  assert.equal((await mf.dispatchFetch(url, {headers})).status, 503);
  assert.equal((await mf.dispatchFetch(url + '?account=someone', {headers})).status, 400);
  assert.equal((await mf.dispatchFetch(url, {method:'POST',headers})).status, 405);
});

test('private health probes isolate failure and redact arbitrary upstream data', async () => {
  const paths = [];
  const mf = runtime(env, {
    KINGS_API: async request => { paths.push(new URL(request.url).pathname); return Response.json({ ok: true, token: 'private-upstream-data', users: ['personal-record'] }); },
    LACUNA_OPS: async request => { paths.push(new URL(request.url).pathname); return new Response('private-error-details', { status: 503 }); }
  });
  const response = await mf.dispatchFetch('https://admin.quietatlas.io/api/overview', { headers: { 'Cf-Access-Jwt-Assertion': await token() } });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.schemaVersion, 1);
  assert.equal(data.resources.find(r => r.resourceId === 'kings-search').availability, 'reachable');
  assert.equal(data.resources.find(r => r.resourceId === 'lacuna').availability, 'unavailable');
  const darts = data.resources.find(r => r.resourceId === 'darts-vs-squirts');
  assert.equal(darts.availability, 'unknown');
  assert.equal(darts.latencyMs, null);
  assert.equal(darts.evidence, 'not-connected');
  assert.equal(data.resources.find(r => r.resourceId === 'nomadic-hearth').availability, 'unknown');
  assert.equal(data.resources.find(r => r.resourceId === 'quiet-atlas').availability, 'reachable');
  assert.ok(data.resources.every(r => r.monitoring === 'pending'));
  assert.doesNotMatch(JSON.stringify(data), /private-|personal-record/);
  assert.deepEqual(paths.sort(), ['/health', '/health']);
});

test('oversized, malformed and never-completing health responses are bounded', async () => {
  const resource = { id: 'kings-search', kind: 'game', migration: 'linked', capabilities: ['service-reachability'] };
  for (const response of [new Response('x'.repeat(5000)), new Response('not-json'), Response.json({ ok: false })]) {
    assert.equal((await services.probe(resource, { ...env, KINGS_API: { fetch: async () => response } })).availability, 'unavailable');
  }
  const started = Date.now();
  const status = await services.probe(resource, { ...env, KINGS_API: { fetch: () => new Promise(() => {}) } });
  assert.equal(status.availability, 'unavailable');
  assert.ok(Date.now() - started < 4000);
});

test('local preview makes no production health calls and preserves brand artwork', async () => {
  const mf = runtime({ ...env, ENVIRONMENT: 'local', ACCESS_AUD: '' }, {
    KINGS_API: () => { throw new Error('Local preview must not contact games'); }
  });
  const response = await mf.dispatchFetch('http://localhost/api/overview');
  assert.ok((await response.json()).resources.every(r => r.availability === 'unknown'));
  const original = await readFile('../../public/logo.png');
  assert.deepEqual(await readFile('dist/logo.png'), original);
});

test('built pages use external scripts and styles compatible with the strict CSP', async () => {
  const html = await readFile('dist/index.html', 'utf8');
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/);
  assert.doesNotMatch(html, /<style\b/);
  assert.match(html, /<script[^>]*\bsrc="\/_astro\/[^\"]+\.js"/);
});

test('every inline hydration script/style has an exact CSP hash and unsafe sources stay absent', async () => {
  const manifest=JSON.parse(await readFile('.generated/csp.json','utf8'));
  async function scan(path) {
    for (const item of await readdir(path,{withFileTypes:true})) {
      const child=`${path}/${item.name}`;
      if (item.isDirectory()) await scan(child);
      else if (item.name.endsWith('.html')) {
        const html=await readFile(child,'utf8');
        for (const [tag,key] of [['script','scripts'],['style','styles']]) for (const match of html.matchAll(new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)<\\/${tag}>`,'g'))) {
          if (/\bsrc=|type="application\/json"/.test(match[1]) || !match[2].trim()) continue;
          assert.ok(manifest[key].includes(`'sha256-${createHash('sha256').update(match[2]).digest('base64')}'`),child);
        }
      }
    }
  }
  await scan('dist');
  const mf=runtime();const response=await mf.dispatchFetch('https://console.test/games/kings-search/',{headers:{'Cf-Access-Jwt-Assertion':await token()}});
  const csp=response.headers.get('content-security-policy');
  for (const hash of [...manifest.scripts,...manifest.styles]) assert.ok(csp.includes(hash));
  assert.doesNotMatch(csp,/unsafe-inline|unsafe-eval|https:/);
});

test('game reads use named RPC with the verified actor, explicit stage, allowed queries and bounded failures', async () => {
  const fixture=`import {WorkerEntrypoint} from 'cloudflare:workers';
  export class Kings extends WorkerEntrypoint {
    async read(request) {if(request.actor.subject!=='verified-owner'||request.actor.role!=='owner'||request.resourceId!=='kings-search'||request.environment!==this.env.environment)throw Error('wrong actor or environment');
      if(request.query?.search==='failure')throw Error('private upstream token');
      return {status:200,body:{ok:true,data:[{id:'fixture-record',environment:this.env.environment}],total:1}};}
    async getSummary(request){if(request.actor.subject!=='verified-owner')throw Error('bad actor');return {schemaVersion:1,resourceId:request.resourceId,collectedAt:new Date().toISOString(),readiness:'ready',metrics:[{key:'totalUsers',value:2,unit:'count',window:'current',source:'fixture'}]};}
    async mutate(request){if(request.actor.subject!=='verified-owner'||request.environment!==this.env.environment)throw Error('bad actor');return {status:200,body:{ok:true,data:{action:request.action,target:request.targetId,count:request.count,key:request.idempotencyKey}}};}
    async getAudit(request){if(request.actor.subject!=='verified-owner')throw Error('bad actor');return {status:200,body:{ok:true,data:[],total:0}};}
  }
  export class AccountReports extends WorkerEntrypoint {
    async getWebsite(request){if(request.actor.subject!=='verified-owner'||request.actor.role!=='owner'||request.resourceId!=='quiet-atlas'||request.environment!=='production')throw Error('wrong site actor');if(request.hours===720)throw Error('private website credential');return {schemaVersion:1,resourceId:'quiet-atlas',available:true,queriedAt:'2026-10-01T12:00:00.000Z',pageViews:request.hours,visits:2,metrics:[{key:'lcp',samples:3,good:2,needsImprovement:1,poor:0,private:'private-metric'},{key:'unknown',secret:'private-metric'}],token:'private-site-secret'};}
    async getInfrastructure(request) {
      if (request.actor.subject !== 'verified-owner' || request.resourceId !== 'darts-vs-squirts' || request.environment !== 'production')
        throw Error('wrong account reporting context');
      return {
        schemaVersion:1, available:true, monthlyBudgetUsd:25, durableObjects:{requests:8},
        workers:[
          {resourceId:'kings-search',service:'kings-search-admin',requests:4},
          {resourceId:'darts-vs-squirts',service:'darts-vs-squirts-signaling'},
          {resourceId:'darts-vs-squirts',service:'darts-vs-squirts-signaling-staging'},
          {resourceId:'darts-vs-squirts',service:'darts-vs-squirts-ops'},
          {resourceId:'darts-vs-squirts',service:'darts-vs-squirts-feedback',requests:2}
        ],
        turn:{account_egress_gb:0,game_egress_gb:0}
      };
    }
  }
  export default {fetch(){return new Response('no public RPC',{status:404});}};`;
  const mf=runtime(env,{KINGS_ADMIN:{name:'kings',entrypoint:'Kings'},KINGS_STAGE:{name:'kings-stage',entrypoint:'Kings'},ACCOUNT_REPORTS:{name:'account',entrypoint:'AccountReports'}},[
    {name:'kings',modules:true,script:fixture,compatibilityDate:'2026-10-08',bindings:{environment:'production'}},
    {name:'kings-stage',modules:true,script:fixture,compatibilityDate:'2026-10-08',bindings:{environment:'staging'}},
    {name:'account',modules:true,script:fixture,compatibilityDate:'2026-10-08'}]);
  const headers={'Cf-Access-Jwt-Assertion':await token(),'X-Console-Actor':'browser-forgery'};
  async function request(path,status=200,options={}) {const response=await mf.dispatchFetch('https://console.test'+path,{headers,...options});assert.equal(response.status,status,path);return response;}
  for(const path of ['/api/kings/users?limit=1&search=Fixture','/api/kings/users/fixture-record','/api/kings/characters','/api/kings/campaigns','/api/kings/active-campaigns','/api/kings/invite-codes','/api/kings/stats']) {
    const data=await (await request(path)).json();assert.equal(data.data[0].environment,'production');
  }
  const stage=await (await request('/api/kings/users?environment=staging')).json();assert.equal(stage.data[0].environment,'staging');
  for(const path of ['/api/kings/users?actor=forged','/api/kings/users?limit=1&limit=2','/api/kings/users?environment=unknown']) await request(path,400);
  for (const environment of ['production', 'staging']) {
    const summary = await (await request('/api/games/kings-search/summary?environment=' + environment)).json();
    assert.equal(summary.resourceId, 'kings-search');
    assert.equal(summary.environment, environment);
    assert.equal(summary.metrics[0].value, 2);
  }
  await request('/api/kings/unsupported',404);await request('/api/kings/users',403,{method:'DELETE'});
  const commandHeaders={...headers,Origin:'https://console.test','Content-Type':'application/json','Idempotency-Key':crypto.randomUUID(),'Sec-Fetch-Site':'same-origin'};
  const command=async(path,method,body={},status=200,extraHeaders={})=>request(path,status,{method,body:JSON.stringify(body),headers:{...commandHeaders,...extraHeaders}});
  for(const [path,method,action] of [['/api/kings/users/fixture','DELETE','user_delete'],['/api/kings/characters/fixture/revive','POST','character_revive'],['/api/kings/active-campaigns/character/fixture','DELETE','slots_clear_character'],['/api/kings/active-campaigns/campaign/fixture','DELETE','slots_clear_campaign'],['/api/kings/invite-codes/abc123','DELETE','invite_delete'],['/api/kings/invite-codes','POST','invites_create']])assert.equal((await (await command(path,method)).json()).data.action,action);
  await command('/api/kings/invite-codes?environment=staging','POST',{count:2});
  await command('/api/kings/invite-codes','POST',{count:51},400);
  await command('/api/kings/invite-codes','POST',{actor:'forged'},400);
  await command('/api/kings/users/fixture','DELETE',{actor:'forged'},400);
  await command('/api/kings/users/fixture','DELETE',{},403,{Origin:'https://evil.test'});
  await command('/api/kings/users/fixture','DELETE',{},400,{'Idempotency-Key':'invalid'});
  await command('/api/kings/users/fixture','DELETE',{},415,{'Content-Type':'text/plain'});
  await command('/api/kings/users/fixture','DELETE',{padding:'x'.repeat(3000)},413);
  await command('/api/kings/users','DELETE',{},405);
  await request('/api/kings/audit');
  const usage = await (await request('/api/infrastructure')).json();
  assert.deepEqual(usage.workers, [
    {resourceId:'kings-search',service:'kings-search-admin',requests:4},
    {resourceId:'darts-vs-squirts',service:'darts-vs-squirts-feedback',requests:2}
  ]);
  assert.deepEqual(usage.turn, {account_egress_gb:0});
  assert.equal(usage.durableObjects.requests, 8);
  assert.equal(usage.monthlyBudgetUsd, 25);
  await request('/api/infrastructure?account=other',400);
  const site=await (await request('/api/sites/quiet-atlas?hours=24')).json();
  assert.equal(site.pageViews,24);assert.equal(site.visits,2);assert.equal(site.publication.commit,'a'.repeat(40));
  assert.deepEqual(site.metrics[0],{key:'lcp',samples:3,good:2,needsImprovement:1,poor:0});
  assert.equal(site.metrics.length,3);assert.doesNotMatch(JSON.stringify(site),/private-|verified-owner/);
  for(const query of ['hours=1','hours=24&hours=168','site=other','actor=forged','environment=staging','hours=24%22'])await request('/api/sites/quiet-atlas?'+query,400);
  await request('/api/sites/quiet-atlas',405,{method:'POST'});
  const missing=await (await request('/api/sites/quiet-atlas?hours=720')).json();assert.equal(missing.available,false);assert.equal(missing.pageViews,null);assert.ok(missing.publication.available);assert.doesNotMatch(JSON.stringify(missing),/private website credential/);
  const failure=await (await request('/api/kings/users?search=failure',503)).text();assert.doesNotMatch(failure,/private upstream token/);
  const denied=await mf.dispatchFetch('https://console.test/api/kings/users');assert.equal(denied.status,401);
  const page=await request('/games/kings-search/users/fixture-record');assert.match(await page.text(),/King’s Search/);
});

test('verified owners cannot use retired Darts monitoring or admission routes', async () => {
  const mf = runtime();
  const root = 'https://console.test/api/games/darts-vs-squirts/';
  const headers = {'Cf-Access-Jwt-Assertion':await token()};
  for (const endpoint of ['summary','monitoring','audit','admission']) {
    const response = await mf.dispatchFetch(root + endpoint, { headers });
    assert.equal(response.status, 404, endpoint);
    assert.equal((await response.json()).error, 'not_found');
  }
  for (const action of ['admission_pause','admission_resume']) {
    const response = await mf.dispatchFetch(root + 'admission?environment=staging', {
      method:'POST', body:JSON.stringify({action}),
      headers:{...headers, Origin:'https://console.test', 'Content-Type':'application/json', 'Idempotency-Key':crypto.randomUUID()}
    });
    assert.equal(response.status, 405);
    assert.equal((await response.json()).error, 'method_not_allowed');
  }
});

const expensesUrl = 'https://console.test/api/expenses';
const sampleExpense = {
  date: '2026-04-02', vendor: 'Sample', item: 'Demo', category: 'Equipment', status: 'Paid receipt',
  classification: 'Business-specific', currency: 'CAD', gross: 14.50, cad: 14.50, receiptId: 'EX-1'
};
const sampleChange = {
  action: 'add', expenses: [sampleExpense],
  reconciliation: [{ priority: 'High', merchant: 'Sample', missing: 'Evidence' }]
};

async function ledgerRuntime(bindings = env) {
  const mf = runtime(bindings, {}, [], undefined, ['EXPENSES']);
  const db = await mf.getD1Database('EXPENSES', 'console-test');
  const migration = await readFile('migrations/expenses/0001_ledger.sql', 'utf8');
  const sql = migration.split(';').map(s => s.trim()).filter(Boolean);
  await db.batch(sql.map(statement => db.prepare(statement)));
  const headers = { 'Cf-Access-Jwt-Assertion': await token() };
  const read = () => mf.dispatchFetch(expensesUrl, { headers });
  const write = (change, key = crypto.randomUUID(), extraHeaders = {}) => mf.dispatchFetch(expensesUrl, {
    method: 'POST',
    headers: { ...headers, Origin: 'https://console.test', 'Content-Type': 'application/json',
      'Idempotency-Key': key, ...extraHeaders },
    body: JSON.stringify(change)
  });
  return { db, mf, headers, read, write };
}

test('Expenses requires owner access, exact origin, JSON and an idempotency key, and stays offline locally', async () => {
  const { mf, headers, read, write } = await ledgerRuntime();
  const outsider = { 'Cf-Access-Jwt-Assertion': await token({ email: 'other@example.com' }) };
  assert.equal((await mf.dispatchFetch(expensesUrl)).status, 401);
  assert.equal((await mf.dispatchFetch(expensesUrl, { headers: outsider })).status, 403);
  assert.equal((await mf.dispatchFetch(expensesUrl + '?user=other', { headers })).status, 400);
  const removed = await mf.dispatchFetch(expensesUrl, { method: 'DELETE', headers });
  assert.equal(removed.status, 405);
  assert.equal(removed.headers.get('Allow'), 'GET, POST');
  for (const [extra, status] of [
    [outsider, 403], [{ Origin: 'https://other.test' }, 403], [{ Origin: '' }, 403],
    [{ 'Sec-Fetch-Site': 'cross-site' }, 403], [{ 'Content-Type': 'text/plain' }, 415],
    [{ 'Idempotency-Key': '' }, 400], [{ 'Idempotency-Key': 'invalid' }, 400]
  ]) {
    assert.equal((await write(sampleChange, undefined, extra)).status, status);
  }
  assert.equal((await write({ action: 'delete', row: 1 })).status, 400);
  assert.equal((await write({ ...sampleChange, expenses: [{ ...sampleExpense, gross: 'bad' }] })).status, 400);
  const oversized = await write({ ...sampleChange, notes: 'x'.repeat(128 * 1024) });
  assert.ok([400, 413].includes(oversized.status));
  assert.deepEqual((await (await read()).json()).expenses, []);
  const local = await ledgerRuntime({ ...env, ENVIRONMENT: 'local', ACCESS_AUD: '' });
  const unavailable = await local.mf.dispatchFetch('http://localhost/api/expenses');
  assert.equal(unavailable.status, 503);
  assert.deepEqual(await unavailable.json(), { error: 'expenses_unavailable' });
  assert.equal((await runtime().dispatchFetch(expensesUrl, { headers })).status, 503);
});

test('Ledger retries, duplicate receipts and concurrent changes preserve atomic owner audit records', async () => {
  const { db, read, write } = await ledgerRuntime();
  const key = crypto.randomUUID();
  const save = await write(sampleChange, key);
  assert.equal(save.status, 200);
  assert.deepEqual(await save.json(), { ok: true });
  assert.equal((await write(sampleChange, key)).status, 200);
  const another = { ...sampleExpense, receiptId: 'EX-2' };
  assert.equal((await write({ action: 'add', expenses: [another] }, key)).status, 409);
  const conflictingBatch = { ...sampleChange, expenses: [another, sampleExpense] };
  assert.equal((await write(conflictingBatch)).status, 409);
  const duplicateTask = { priority: 'Low', merchant: ' sample ', missing: 'EVIDENCE' };
  assert.equal((await write({ action: 'add', expenses: [another], reconciliation: [duplicateTask] })).status, 409);

  const response = await read();
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  const data = await response.json();
  assert.deepEqual(Object.keys(data).sort(), ['expenses', 'reconciliation', 'schemaVersion', 'syncedAt']);
  assert.ok(Number.isFinite(Date.parse(data.syncedAt)));
  assert.equal(data.expenses.length, 1);
  assert.equal(data.reconciliation.length, 1);
  assert.equal(data.expenses[0].cad, 1450);
  assert.equal(data.expenses[0].gstCad, null);
  assert.doesNotMatch(JSON.stringify(data), /verified-owner|digest|dedupe|created_by_change/);
  const { row, revision } = data.expenses[0];
  const edit = { action: 'edit', row, revision, expense: { ...sampleExpense, notes: 'Reviewed' } };
  assert.equal((await write({ ...edit, row: row + 100 })).status, 409);
  const edits = await Promise.all([write(edit), write(edit)]);
  assert.deepEqual(edits.map(result => result.status).sort(), [200, 409]);
  const revised = (await (await read()).json()).expenses[0];
  assert.equal(revised.revision, revision + 1);
  assert.equal(revised.notes, 'Reviewed');

  const task = data.reconciliation[0];
  const resolve = { action: 'resolve', row: task.row, revision: task.revision };
  const resolveKey = crypto.randomUUID();
  assert.equal((await write({ ...resolve, revision: task.revision + 1 })).status, 409);
  assert.equal((await write(resolve, resolveKey)).status, 200);
  assert.equal((await write(resolve, resolveKey)).status, 200);
  assert.equal((await write({ ...resolve, revision: task.revision + 1 })).status, 409);
  assert.deepEqual((await (await read()).json()).reconciliation, []);
  assert.deepEqual(await db.prepare('SELECT resolved, revision FROM reconciliation').first(),
    { resolved: 1, revision: task.revision + 1 });
  const audit = await db.prepare('SELECT actor, action, target_id, prior_revision FROM expense_changes ORDER BY rowid').all();
  assert.deepEqual(audit.results, [
    { actor: 'verified-owner', action: 'add', target_id: null, prior_revision: null },
    { actor: 'verified-owner', action: 'edit', target_id: row, prior_revision: revision },
    { actor: 'verified-owner', action: 'resolve', target_id: task.row, prior_revision: task.revision }
  ]);
  await db.prepare('UPDATE expenses SET payload = ?').bind('{"private":"internal-only"}').run();
  const unavailable = await read();
  assert.equal(unavailable.status, 503);
  assert.deepEqual(await unavailable.json(), { error: 'expenses_unavailable' });
});

const eosUrl = 'https://console.test/api/games/darts-vs-squirts/eos';
const eosAuth = { group_id:'zwclljjbtmfs', id:'r72khk011yj0', status:'operational' };
const eosLobbies = { group_id:'zwclljjbtmfs', id:'m4xvxnmqdhp5', status:'degraded_performance' };
const eosP2p = { group_id:'zwclljjbtmfs', id:'8t9qmrkcsp44', status:'partial_outage' };

test('only the owner can read EOS status and no credentials are sent to Epic', async () => {
  const requests = [];
  const mf = runtime(env, {}, [], request => {
    requests.push(request);
    return Response.json({ components:[eosP2p, eosAuth, eosLobbies], extra:'unrelated' });
  });
  const headers = { 'Cf-Access-Jwt-Assertion':await token(), Authorization:'Bearer private', Cookie:'owner=private' };
  assert.equal((await mf.dispatchFetch(eosUrl)).status, 401);
  const outsider = { 'Cf-Access-Jwt-Assertion':await token({ email:'other@example.com' }) };
  assert.equal((await mf.dispatchFetch(eosUrl, { headers:outsider })).status, 403);
  assert.equal((await mf.dispatchFetch(eosUrl + '?game=other', { headers })).status, 400);
  const post = await mf.dispatchFetch(eosUrl, { headers, method:'POST' });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('Allow'), 'GET');
  assert.equal(requests.length, 0);
  const response = await mf.dispatchFetch(eosUrl, { headers });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  const data = await response.json();
  assert.ok(Number.isFinite(Date.parse(data.checkedAt)));
  assert.deepEqual(data, {
    schemaVersion:1, checkedAt:data.checkedAt,
    components:{ authentication:'operational', lobbies:'degraded_performance', p2p:'partial_outage' }
  });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].method, 'GET');
  assert.equal(requests[0].headers.get('Accept'), 'application/json');
  for (const name of Object.keys(headers)) assert.equal(requests[0].headers.has(name), false, name);
});

test('EOS isolates missing, invalid, duplicate and unrelated components', async () => {
  const headers = { 'Cf-Access-Jwt-Assertion':await token() };
  let components;
  const mf = runtime(env, {}, [], () => Response.json({ components }));
  for (const [rows, expected] of [
    [[{...eosAuth, status:'major_outage'}, {...eosP2p, status:'under_maintenance'}],
      { authentication:'major_outage', lobbies:'unknown', p2p:'under_maintenance' }],
    [[{...eosAuth, group_id:'other'}, eosLobbies, eosLobbies, {...eosP2p, status:'unexpected'}],
      { authentication:'unknown', lobbies:'unknown', p2p:'unknown' }],
    [[eosAuth, {...eosAuth, group_id:'other'}, {...eosLobbies, status:null}, eosP2p],
      { authentication:'operational', lobbies:'unknown', p2p:'partial_outage' }]
  ]) {
    components = rows;
    const response = await mf.dispatchFetch(eosUrl, { headers });
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).components, expected);
  }
});

test('EOS returns unavailable on feed failures and stays offline in local preview', async () => {
  const headers = { 'Cf-Access-Jwt-Assertion':await token() };
  let feed;
  let calls = 0;
  function epicFeed() {
    calls++;
    return feed;
  }
  async function unavailable(response) {
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error:'eos_status_unavailable' });
  }
  const local = runtime({ ...env, ENVIRONMENT:'local', ACCESS_AUD:'' }, {}, [], epicFeed);
  await unavailable(await local.dispatchFetch(eosUrl.replace('https://console.test', 'http://localhost')));
  assert.equal(calls, 0);
  const mf = runtime(env, {}, [], epicFeed);
  const failures = [
    Response.json({ components:[] }, { status:502 }),
    new Response(null, { status:302, headers:{ Location:'https://status.epicgames.com/api/v2/components.json' } }),
    new Response('{"components":[]}'),
    new Response('malformed', { headers:{ 'Content-Type':'application/json' } }),
    Response.json({ components:null }),
    Response.json({ components:[], extra:'x'.repeat(128 * 1024) })
  ];
  for (const failure of failures) {
    feed = failure;
    await unavailable(await mf.dispatchFetch(eosUrl, { headers }));
  }
  assert.equal(calls, failures.length);
});

test('published build probes use the fixed website, bounded metadata and no arbitrary upstream fields',async t=>{
  const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
  globalThis.fetch=async url=>{assert.equal(url,'https://quietatlas.io/build.json');return Response.json({schemaVersion:1,commit:'a'.repeat(40),builtAt:'2026-10-01T12:00:00.000Z',secret:'private-build'});};
  assert.deepEqual(await website.publishedWebsite(),{available:true,commit:'a'.repeat(40),builtAt:'2026-10-01T12:00:00.000Z'});
  for(const response of [new Response('x'.repeat(5000),{headers:{'content-type':'application/json'}}),Response.json({schemaVersion:1,commit:'invalid',builtAt:'invalid'}),new Response('redirect',{status:302}),new Response('never-json')]) {
    globalThis.fetch=async()=>response;assert.equal((await website.publishedWebsite()).available,false);
  }
  globalThis.fetch=()=>new Promise(()=>{});const start=Date.now();assert.equal((await website.publishedWebsite()).available,false);assert.ok(Date.now()-start<4000);
});

test('alpha shows only allowlisted owner data and fails closed without a service', async () => {
  const path = 'https://console.test/api/games/darts-vs-squirts/alpha';
  const headers = {'Cf-Access-Jwt-Assertion':await token()};
  const missing = runtime();
  assert.equal((await missing.dispatchFetch(path,{headers})).status,503);
  const note = {day:'2026-12-20',build:'0.1.4-dev.165',mode:'menu',rating:4,topic:'general',message:'Works well'};
  const counts = [{ mode:'online', event:'start', n:3 }, { mode:'online', event:'finish', n:2 }];
  const mf = runtime(env,{DARTS_ALPHA:async request => {
    assert.equal(request.url,'https://console-service.internal/summary');
    return Response.json({version:1,since:note.day,counts:counts.map(row => ({...row,playerId:'hidden'})),notes:[{...note,playerId:'hidden'}],secret:'hidden'});
  }});
  assert.equal((await mf.dispatchFetch(path)).status,401);
  const response = await mf.dispatchFetch(path,{headers});
  assert.equal(response.status,200);
  assert.equal(response.headers.get('Cache-Control'),'private, no-store');
  assert.deepEqual(await response.json(),{since:note.day,counts,notes:[note]});
  assert.equal((await mf.dispatchFetch(path + '?environment=staging',{headers})).status,400);
  assert.equal((await mf.dispatchFetch(path,{headers,method:'POST'})).status,405);
});

test('Bullet Well passes on known counts only and fails closed', async () => {
  const path = 'https://console.test/api/games/bullet-well';
  const headers = { 'Cf-Access-Jwt-Assertion': await token() };
  assert.equal((await runtime().dispatchFetch(path + '?days=7', { headers })).status, 503);
  const good = {
    version: 1, days: 7, since: '2026-12-22', checkedAt: '2026-12-28T10:00:00.000Z',
    daily: [{ day: '2026-12-28', players: 3, runs: 9 }],
    counts: [{ key: 'open', n: 3 }, { key: 'controls:two-fixed', n: 9 }, { key: 'back:7', n: 1 }],
    platforms: [{ os: 'windows-demo', n: 3 }], builds: [{ app: '1.0.0', n: 3 }],
    cohorts: [{ back: 1, players: 4, returned: 2 }]
  };
  let answer = good;
  const mf = runtime(env, { BULLET_WELL_COUNTS: async request => {
    assert.equal(request.url, 'https://console-service.internal/summary?days=7');
    return Response.json(answer);
  } });
  const read = (query = '?days=7', init) => mf.dispatchFetch(path + query, { headers, ...init });
  assert.equal((await mf.dispatchFetch(path + '?days=7')).status, 401);
  answer = { ...good, secret: 'hidden', daily: good.daily.map(row => ({ ...row, player: 'hidden' })) };
  assert.deepEqual(await (await read()).json(), {
    schemaVersion: 1, resourceId: 'bullet-well', days: 7, since: good.since, checkedAt: good.checkedAt, daily: good.daily,
    counts: { open: 3, 'controls:two-fixed': 9, 'back:7': 1 },
    platforms: [{ name: 'windows-demo', players: 3 }], builds: [{ name: '1.0.0', players: 3 }], cohorts: good.cohorts
  });
  for (const query of ['', '?days=8', '?days=7&x=1', '?x=1&days=7', '?days=7&days=30']) assert.equal((await read(query)).status, 400, query);
  assert.equal((await read('?days=7', { method: 'POST' })).status, 405);
  for (const bad of [
    null, { ...good, version: 2 }, { ...good, days: 30 }, { ...good, since: 'soon' }, { ...good, counts: [{ key: 'email:me', n: 1 }] },
    { ...good, counts: [{ key: 'open', n: -1 }] }, { ...good, builds: [{ app: '<b>', n: 1 }] }, { ...good, platforms: [{ os: 'x', n: 1 }] },
    { ...good, daily: Array(9).fill(good.daily[0]) }, { ...good, pad: 'x'.repeat(50000) }
  ]) { answer = bad; assert.equal((await read()).status, 503, JSON.stringify(bad).slice(0, 80)); }
});
