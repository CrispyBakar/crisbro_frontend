import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
const require = createRequire(import.meta.url);
const root = resolve('.');
function environment(extra = {}) {
  const cache = new Map();
  const redirects = [];
  const window = { location: { origin: 'https://crisbro.test', pathname: '/vouchers', replace: value => redirects.push(value) } };
  const globals = { window, URL, URLSearchParams, Response, Request, Headers, AbortSignal, AbortController, TextDecoder, Uint8Array, DataView, setTimeout, clearTimeout, setInterval, clearInterval, console, ...extra };
  function load(file) {
    const path = resolve(file);
    if (cache.has(path)) return cache.get(path);
    const exports = {};
    cache.set(path, exports);
    const source = readFileSync(path, 'utf8').replaceAll('import.meta.env.VITE_API_BASE_URL', '"https://api.test/api"').replaceAll('import.meta.env.DEV', 'false');
    const compiled = ts.transpileModule(source, { fileName: path, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
    vm.runInNewContext(compiled, { ...globals, exports, require: name => {
      if (extra.modules && name in extra.modules) return extra.modules[name];
      if (name.startsWith('@/')) return load(resolve(root, 'src', name.slice(2)) + '.ts');
      if (name.startsWith('.')) return load(resolve(dirname(path), name) + '.ts');
      return require(name);
    } }, { filename: path });
    return exports;
  }
  return { load, window, redirects };
}
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...headers } });

test('SEC-06 safe URL validation rejects scripts, credentials, encoded separators and malformed legacy data', () => {
  const { safeUrl } = environment().load('src/lib/safe-url.ts');
  for (const value of ['javascript:alert(1)', 'data:text/html,x', 'vbscript:x', 'file:///tmp/x', '//evil.test', '/\\evil.test', '/%2f%2fevil.test', '/%252fevil.test', '/%0aevil', 'https://user:pass@evil.test', ' https://evil.test', 'https://evil.test/%xx', null, {}]) {
    assert.equal(safeUrl(value, 'internal'), null, String(value));
    assert.equal(safeUrl(value, 'external'), null, String(value));
  }
  assert.equal(safeUrl('/vouchers?tab=available', 'internal'), '/vouchers?tab=available');
  assert.equal(safeUrl('https://crisbro.test/redeem', 'internal'), '/redeem');
  assert.equal(safeUrl('https://evil.test', 'internal'), null);
  assert.equal(safeUrl('http://example.test', 'external'), null);
  assert.equal(safeUrl('https://example.test/order', 'external'), 'https://example.test/order');
});
test('SEC-06 banner schema applies same policy for create/edit, including disable and orderulang', () => {
  const { createBannerSchema } = environment().load('src/schemas/banner.ts');
  for (const redirect_type of ['disable', 'orderulang']) assert.equal(createBannerSchema.safeParse({ title: 'test', redirect_type }).success, true);
  assert.equal(createBannerSchema.safeParse({ title: 'test', redirect_type: 'external', url: 'javascript:alert(1)' }).success, false);
  assert.equal(createBannerSchema.safeParse({ title: 'test', redirect_type: 'internal', url: 'https://evil.test' }).success, false);
  assert.equal(createBannerSchema.safeParse({ title: 'test', redirect_type: 'external', url: 'https://example.test' }).success, true);
});
test('SEC-02 invalid session cancels requests then clears cache and redirects once', async () => {
  const env = environment({ fetch: async () => json({ code: 'SESSION_INVALID', message: 'Invalid token' }, 401) });
  const { queryClient } = env.load('src/lib/query-client.ts');
  queryClient.setQueryData(['auth', 'profile'], { user_id: 'old' });
  queryClient.setQueryData(['vouchers', 'old'], ['private-code']);
  const session = env.load('src/lib/session.ts');
  const signal = session.sessionSnapshot().signal;
  const { apiFetch } = env.load('src/lib/api-fetch.ts');
  await assert.rejects(apiFetch('https://api.test/api/redeem-transactions/me'), error => error.status === 401);
  assert.equal(signal.aborted, true);
  assert.equal(queryClient.getQueryData(['vouchers', 'old']), undefined);
  assert.equal(queryClient.getQueryData(['auth', 'profile']), null);
  assert.deepEqual(env.redirects, ['/login?session=expired']);
  await assert.rejects(apiFetch('https://api.test/api/redeem-transactions/me'));
  assert.equal(env.redirects.length, 1);
  queryClient.clear();
});
test('SEC-02 ordinary permission and pending phone 403 do not revoke session', async () => {
  for (const message of ['Forbidden', 'Please validate your phone number']) {
    const env = environment({ fetch: async () => json({ message }, 403) });
    const { queryClient } = env.load('src/lib/query-client.ts');
    queryClient.setQueryData(['auth', 'profile'], { user_id: 'customer' });
    const res = await env.load('src/lib/api-fetch.ts').apiFetch('https://api.test/api/profile');
    assert.equal(res.status, 403);
    assert.equal(queryClient.getQueryData(['auth', 'profile']).user_id, 'customer');
    assert.equal(env.redirects.length, 0);
    queryClient.clear();
  }
});
test('SEC-02 deactivation selects admin login and does not loop on login page', async () => {
  const env = environment({ fetch: async () => json({ code: 'ACCOUNT_INACTIVE' }, 403) });
  env.window.location.pathname = '/admin/customers';
  await assert.rejects(env.load('src/lib/api-fetch.ts').apiFetch('https://api.test/api/customers'));
  assert.deepEqual(env.redirects, ['/admin/login?session=inactive']);
  env.load('src/lib/query-client.ts').queryClient.clear();
});
test('SEC-02 account switch drops late old responses and auth errors never retry', async () => {
  let finish;
  const env = environment({ fetch: () => new Promise(resolve => { finish = resolve; }) });
  const { queryClient } = env.load('src/lib/query-client.ts');
  const api = env.load('src/lib/api-fetch.ts');
  queryClient.setQueryData(['auth', 'profile'], { user_id: 'A' });
  const pending = api.apiFetch('https://api.test/api/customers');
  await env.load('src/lib/session.ts').resetSession();
  queryClient.setQueryData(['auth', 'profile'], { user_id: 'B' });
  finish(json({ private: 'A' }));
  await assert.rejects(pending, error => error.status === 401);
  assert.equal(queryClient.getQueryData(['auth', 'profile']).user_id, 'B');
  const { ApiSecurityError } = env.load('src/lib/api-security.ts');
  assert.equal(queryClient.getDefaultOptions().queries.retry(0, new ApiSecurityError('expired', 401)), false);
  queryClient.clear();
});
test('SEC-02 anonymous profile probe and incorrect login do not redirect or revoke', async () => {
  const env = environment({ fetch: async () => json({ code: 'AUTH_REQUIRED' }, 401) });
  const api = env.load('src/lib/api-fetch.ts');
  assert.equal((await api.apiFetch('https://api.test/api/profile')).status, 401);
  assert.equal((await api.apiFetch('https://api.test/api/login', { method: 'POST' })).status, 401);
  assert.equal(env.load('src/lib/session.ts').sessionSnapshot().invalid, false);
  assert.equal(env.redirects.length, 0);
  env.load('src/lib/query-client.ts').queryClient.clear();
});
test('SEC-08 denied/not found voucher and birthday detail return null and send no customer id', async () => {
  for (const status of [403, 404, 422]) {
    const calls = [];
    const env = environment({ fetch: async (url) => { calls.push(url); return json({ message: 'Forbidden' }, status); } });
    assert.equal(await env.load('src/services/redeem-transactions.ts').getMyVoucher('bad/id'), null);
    assert.equal(await env.load('src/services/birthday.ts').getPromoInformation('bad/id'), null);
    assert.ok(calls.every(url => url.includes('bad%2Fid') && !url.includes('customer_id')));
    env.load('src/lib/query-client.ts').queryClient.clear();
  }
});
test('SEC-09 API errors omit raw stacks and personal data, preserving promo recovery metadata', async () => {
  const env = environment({ fetch: async () => json({ message: 'Prisma stack at user alice@example.com token=secret', stack: 'server-stack' }, 500) });
  const res = await env.load('src/lib/api-fetch.ts').apiFetch('https://api.test/api/customers');
  const body = await res.json();
  assert.doesNotMatch(JSON.stringify(body), /Prisma|alice|secret|server-stack/);
  const recovery = environment({ fetch: async () => json({ message: { code: 'PROMO_SYNC_FAILED', runchise_id: 42, stack: 'secret' } }, 502) });
  const result = await recovery.load('src/lib/api-fetch.ts').apiFetch('https://api.test/api/promos');
  assert.equal((await result.json()).message.runchise_id, 42);
});
test('SEC-10 server expiry or encoded server reference expiry is used without hardcoded TTL', () => {
  const { activationReference } = environment().load('src/lib/activation.ts');
  const expiry = Date.now() + 90000;
  const text = `No.ref:${'a'.repeat(64)}.${expiry.toString(36)}`;
  assert.equal(Date.parse(activationReference({ text }).expires_at), expiry);
  assert.equal(activationReference({ text: 'old format' }).expires_at, null);
  assert.equal(activationReference({ text, expires_at: '2027-01-01T00:00:00Z' }).expires_at, '2027-01-01T00:00:00.000Z');
});
test('SEC-10 rate limit retains Retry-After seconds and date, and consumed reference code', async () => {
  const env = environment({ fetch: async () => json({ code: 'RATE_LIMITED' }, 429, { 'Retry-After': '30' }) });
  await assert.rejects(env.load('src/lib/api-fetch.ts').apiFetch('https://api.test/api/send-otp'), error => error.retryAfter === 30 && error.status === 429);
  const { retryAfterSeconds } = env.load('src/lib/api-security.ts');
  assert.equal(retryAfterSeconds(new Date(60000).toUTCString(), 30000), 30);
  const consumed = environment({ fetch: async () => json({ code: 'ACTIVATION_CONSUMED' }, 400) });
  await assert.rejects(consumed.load('src/lib/api-fetch.ts').apiFetch('https://api.test/api/send-otp'), error => error.code === 'ACTIVATION_CONSUMED');
});
test('SEC-12 images validate signatures, decoded dimensions and release bitmap resources', async () => {
  let closed = 0;
  const env = environment({ createImageBitmap: async () => ({ width: 1200, height: 600, close: () => closed++ }) });
  const { validateBannerImage, imageMime, validImageDimensions } = env.load('src/lib/banner-image.ts');
  const file = (bytes, type) => ({ size: bytes.length, type, arrayBuffer: async () => new Uint8Array(bytes).buffer });
  assert.equal(imageMime(new Uint8Array([255,216,255,0])), 'image/jpeg');
  assert.equal(imageMime(new Uint8Array([60,115,118,103])), null);
  await validateBannerImage(file([255,216,255,0], 'image/jpeg'));
  assert.equal(closed, 1);
  await assert.rejects(validateBannerImage(file([255,216,255,0], 'image/png')));
  await assert.rejects(validateBannerImage({ size: 2 * 1024 * 1024 + 1 }));
  assert.equal(validImageDimensions(8193, 1), false);
  assert.equal(validImageDimensions(5000, 5000), false);
  const malformed = environment({ createImageBitmap: async () => { throw Error('decode'); } });
  await assert.rejects(malformed.load('src/lib/banner-image.ts').validateBannerImage(file([255,216,255,0], 'image/jpeg')));
});
test('SEC-11 platform policies agree; no script unsafe-inline/eval; referrer, PWA and geolocation preserved', () => {
  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'));
  const headers = Object.fromEntries(vercel.headers[0].headers.map(h => [h.key, h.value]));
  const policy = headers['Content-Security-Policy-Report-Only'];
  for (const directive of ['default-src', 'script-src', 'style-src', 'img-src', 'font-src', 'connect-src', 'object-src', 'base-uri', 'frame-ancestors', 'form-action', 'worker-src', 'manifest-src']) assert.ok(policy.includes(directive));
  assert.doesNotMatch(policy, /unsafe-eval|script-src[^;]*unsafe-inline|\*\./);
  assert.equal(headers['Referrer-Policy'], 'no-referrer');
  assert.match(headers['Permissions-Policy'], /geolocation=\(self\)/);
  assert.match(policy, /img-src[^;]*blob:/);
  assert.ok(readFileSync('netlify.toml', 'utf8').includes(policy));
  assert.doesNotMatch(readFileSync('public/sw.js', 'utf8'), /caches\.put|caches\.add/);
});
test('SEC-02 every fetch-based service uses the centralized transport', () => {
  for (const name of readdirSync('src/services').filter(n => n.endsWith('.ts'))) {
    const source = readFileSync(`src/services/${name}`, 'utf8');
    if (source.includes('fetch(')) assert.match(source, /apiFetch as fetch/, name);
  }
});

test('SEC-10 activation generator blocks duplicate clicks while pending and clears old result before replacement', async () => {
  let resolveRequest;
  let calls = 0;
  let resets = 0;
  const env = environment({ modules: {
    react: { useRef: value => ({ current: value }), useState: value => [value, () => {}] },
    './use-countdown': { useExpiryCountdown: () => 0 },
    '@/services/auth': { requestActivationText() {} },
    '@tanstack/react-query': { useMutation: () => ({ reset: () => resets++, mutateAsync: () => { calls++; return new Promise(resolve => { resolveRequest = resolve; }); } }) },
  } });
  const hook = env.load('src/hooks/use-phone-activation.ts').useActivationText();
  hook.mutate(); hook.mutate();
  assert.equal(calls, 1);
  assert.equal(resets, 1);
  resolveRequest();
  await new Promise(resolve => setImmediate(resolve));
  hook.mutate();
  assert.equal(calls, 2);
  resolveRequest();
});
test('SEC-02 stale JSON body cannot repopulate a newly authenticated session', async () => {
  let complete;
  const response = json({});
  response.json = () => new Promise(resolve => { complete = resolve; });
  const env = environment({ fetch: async () => response });
  const result = await env.load('src/lib/api-fetch.ts').apiFetch('https://api.test/api/profile');
  const pending = result.json();
  await env.load('src/lib/session.ts').resetSession();
  complete({ user_id: 'previous' });
  await assert.rejects(pending, error => error.status === 401);
});

test('SEC-02 late error parsing from old session cannot revoke the new account', async () => {
  let finish;
  const response = json({}, 401);
  response.clone = () => ({ json: () => new Promise(resolve => { finish = resolve; }) });
  const env = environment({ fetch: async () => response });
  const pending = env.load('src/lib/api-fetch.ts').apiFetch('https://api.test/api/profile');
  await new Promise(resolve => setImmediate(resolve));
  await env.load('src/lib/session.ts').resetSession();
  finish({ code: 'SESSION_INVALID' });
  await assert.rejects(pending);
  assert.equal(env.redirects.length, 0);
  assert.equal(env.load('src/lib/session.ts').sessionSnapshot().invalid, false);
});
