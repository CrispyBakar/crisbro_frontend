import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';

const require = createRequire(import.meta.url);
function load(file, mocks = {}, globals = {}) {
  mocks = { "@/lib/api-fetch": { apiFetch: globals.fetch }, ...mocks };
  const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
    .replaceAll('import.meta.env.VITE_API_BASE_URL', '"https://example.test/api"');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  }});
  const exports = {};
  vm.runInNewContext(outputText, { exports, require: name => name in mocks ? (mocks[name].default ? { __esModule: true, ...mocks[name] } : mocks[name]) : require(name),
    URLSearchParams, AbortSignal, console, ...globals }, { filename: file });
  return exports;
}
const form = load('src/pages/admin_promo/promo-form-utils.ts');
const values = () => ({ ...form.emptyPromoFormValues(), promoType: 'general_promo', name: 'Promo', goal: 'increase_average_sale',
  startDate: '2026-12-02', discountValue: '20', ownerLocation: { id: 77, name: 'Outlet' }, promoCodeCount: '100',
  productRows: [{ key: 1, product: { id: 123, name: 'Must not leak' }, maxQty: '2' }] });
const plain = value => JSON.parse(JSON.stringify(value));

test('general create preserves form settings and excludes all product/category selection', () => {
  const payload = form.buildPromoPayload(values());
  assert.equal(payload.owner_location_id, 77);
  assert.equal(payload.start_date, '02/12/2026');
  assert.equal(payload.is_free_claim, true);
  assert.equal(payload.claim_point_cost, 0);
  assert.equal(payload.promo_reward_attributes.discount_amount, '20');
  assert.equal(payload.promo_rule_attributes.promotion_code_number_of_generated_code, '100');
  for (const attrs of [payload.promo_rule_attributes, payload.promo_reward_attributes]) {
    assert.equal(Object.keys(attrs).some(key => /product.*(ids|condition)|reward_products|maximum_qty/.test(key)), false);
  }
});
test('free → paid → free retains price and PATCH only changes configuration', () => {
  const free = values();
  const paid = { ...free, isFreeClaim: false, claimPointCost: '50', userMaxClaim: '3' };
  assert.equal(form.validateGeneralPromo(paid), null);
  assert.deepEqual(plain(form.diffPromoPayload(form.buildPromoPayload(paid), form.buildPromoPayload(free))), {
    user_max_claim: 3, is_free_claim: false, claim_point_cost: 50,
  });
  const back = { ...paid, isFreeClaim: true };
  assert.deepEqual(plain(form.diffPromoPayload(form.buildPromoPayload(back), form.buildPromoPayload(paid))), { is_free_claim: true });
  assert.equal(form.buildPromoPayload(back).claim_point_cost, 50);
  assert.deepEqual(plain(form.diffPromoPayload(form.buildPromoPayload(back), form.buildPromoPayload(back))), {});
});
test('validates integer quota/price and percentage range', () => {
  for (const patch of [{ userMaxClaim: '0' }, { userMaxClaim: '1.5' }, { isFreeClaim: false, claimPointCost: '0' },
    { claimPointCost: '-1' }, { claimPointCost: '0.5' }, { discountValue: '0' }, { discountValue: '101' }]) {
    assert.ok(form.validateGeneralPromo({ ...values(), ...patch }));
  }
  assert.equal(form.validateGeneralPromo({ ...values(), discountValue: '0.001' }), null);
});
test('loyalty payload retains its selected product and has no general claim fields', () => {
  const payload = form.buildPromoPayload({ ...values(), promoType: 'loyalty_promo' });
  assert.deepEqual(plain(payload.promo_reward_attributes.get_product_ids), [123]);
  assert.equal(payload.user_max_claim, undefined);
});
test('general form renders claim fields without product selector; loyalty retains selector', () => {
  const component = load('src/pages/admin_promo/PromoFormModal.tsx', {
    '@/hooks/use-locations': { useLocations: () => ({ data: { locations: [] } }) },
    './ProductSelect': { default: () => createElement('span', null, 'PRODUCT_SELECTOR') },
    './LocationSelect': { default: () => null }, './LocationMultiSelect': { default: () => null },
    './OrderTypeSelect': { default: () => null }, './promo-detail-utils': { PROMO_TYPE_LABELS: {} },
    './promo-form-utils': form,
  }).default;
  const render = promoType => renderToStaticMarkup(createElement(component, {
    initialValues: { ...values(), promoType }, title: 'Promo', subtitle: '', submitLabel: 'Save', isPending: false,
    onSubmit() {}, onClose() {},
  }));
  const general = render('general_promo');
  assert.match(general, /Maksimal klaim per customer/);
  assert.doesNotMatch(general, /PRODUCT_SELECTOR|Specific Products/);
  assert.match(render('loyalty_promo'), /PRODUCT_SELECTOR/);
});
test('admin general create/list/patch use dedicated endpoints and existing API prefix', async () => {
  const calls = [];
  const api = load('src/services/promo.ts', {}, { fetch: async (...args) => { calls.push(args); return { ok: true, json: async () => ({ data: {} }) }; } });
  await api.createPromo(form.buildPromoPayload(values()));
  await api.getPromos({ generalOnly: true, page: 1 });
  await api.updatePromo({ promo_id: 'local-uuid', generalOnly: true, request: { is_free_claim: false, claim_point_cost: 50 } });
  assert.equal(calls[0][0], 'https://example.test/api/promos/general');
  assert.match(calls[1][0], /\/api\/promos\/general\?page=1/);
  assert.equal(calls[2][0], 'https://example.test/api/promos/general/local-uuid');
  assert.deepEqual(JSON.parse(calls[2][1].body), { is_free_claim: false, claim_point_cost: 50 });
});
test('claim sends only local promo_id with session and CSRF, returns voucher', async () => {
  let call;
  const api = load('src/services/general-promos.ts', {}, { fetch: async (...args) => { call = args; return { ok: true, json: async () => ({ data: { redeem_transaction_id: 'claim', promo_code: 'CODE', points_spent: 50 } }) }; } });
  const result = await api.claimGeneralPromo('local-uuid');
  assert.equal(result.promo_code, 'CODE');
  assert.equal(call[0], 'https://example.test/api/redeem-transactions/general');
  assert.deepEqual(JSON.parse(call[1].body), { promo_id: 'local-uuid' });
  assert.equal(call[1].credentials, 'include');
  assert.equal(call[1].headers['x-csrf-protection'], '1');
});
test('quota, points and stock errors are localized; uncertain result never retries POST', async () => {
  for (const code of ['CLAIM_LIMIT_REACHED', 'INSUFFICIENT_POINTS', 'VOUCHER_UNAVAILABLE']) {
    const api = load('src/services/general-promos.ts', {}, { fetch: async () => ({ ok: false, status: 409, json: async () => ({ message: { code } }) }) });
    await assert.rejects(api.claimGeneralPromo('id'), error => !error.uncertain && !error.message.includes('Gagal memproses'));
  }
  let calls = 0;
  const api = load('src/services/general-promos.ts', {}, { fetch: async () => { calls++; throw new Error('Connection lost'); } });
  await assert.rejects(api.claimGeneralPromo('id'), error => error.uncertain && /riwayat/.test(error.message));
  assert.equal(calls, 1);
});
test('claim refreshes balance, quota, history and point history; retry is disabled', async () => {
  let options;
  const invalidated = [];
  const hooks = load('src/hooks/use-general-promos.ts', {
    '@tanstack/react-query': { useMutation: value => { options = value; }, useQueryClient: () => ({ invalidateQueries: async ({ queryKey }) => invalidated.push(queryKey) }) },
    './use-customer-profile': {}, '@/services/general-promos': { claimGeneralPromo() {} },
  });
  hooks.useClaimGeneralPromo();
  assert.equal(options.retry, false);
  await options.onSettled();
  assert.deepEqual(plain(invalidated), [['general-promos'], ['vouchers'], ['auth', 'profile'], ['point-history', 'me'], ['loyalty-products']]);
});

function elements(node) {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(elements);
  return [node, ...elements(node.props?.children)];
}
test('customer double-click submits once; can_claim=false disables claim', async () => {
  let count = 0;
  let finish;
  const promo = { promo_id: 'id', can_claim: true, points_required: 0, claimed_count: 0, remaining_claims: 2, user_max_claim: 2, location_ids: [] };
  const mutation = { mutateAsync: () => { count++; return new Promise(resolve => { finish = resolve; }); }, reset() {} };
  const page = load('src/pages/customer_vouchers/ClaimVoucherList.tsx', {
    react: { useRef: value => ({ current: value }), useState: value => [value, () => {}] },
    'react-router': { Link: () => null },
    '@/hooks/use-general-promos': { useGeneralPromos: () => ({ data: { data: [promo], meta: { total_pages: 1 } } }), useClaimGeneralPromo: () => mutation },
    '@/hooks/use-customer-profile': { useCustomerProfile: () => ({ data: { phone_verified: true } }) },
    '@/hooks/use-page-title': { usePageTitle() {} },
    '@/services/general-promos': load('src/services/general-promos.ts'),
    '@/lib/date': { formatShortCalendarDate: x => x },
    ...Object.fromEntries(['CustomerPageHeader', 'ConfirmDialog', 'LoadingCircle', 'StateMessage', 'VoucherOutlets'].map(name => [`@/components/${name}`, { default: () => null }])),
  }).default;
  const claimButton = tree => elements(tree).find(el => el.type === 'button' && el.props.children?.startsWith?.('Klaim'));
  const button = claimButton(page({ freeOnly: false }));
  button.props.onClick(); button.props.onClick();
  assert.equal(count, 1);
  finish();
  await Promise.resolve();
  promo.can_claim = false;
  assert.ok(elements(page({ freeOnly: false })).find(el => el.type === 'button' && el.props.children === 'Voucher belum tersedia').props.disabled);
});

test('paid claim opens cost confirmation before sending and uncertainty blocks resubmit', () => {
  let selected = null;
  let stateIndex = 0;
  let submits = 0;
  const api = load('src/services/general-promos.ts');
  const promo = { promo_id: 'id', name: 'Paid promo', can_claim: true, points_required: 50, claimed_count: 0, remaining_claims: 2, user_max_claim: 2, location_ids: [] };
  const mutation = { mutateAsync: async () => { submits++; }, reset() {} };
  const Confirm = () => null;
  const page = load('src/pages/customer_vouchers/ClaimVoucherList.tsx', {
    react: { useRef: value => ({ current: value }), useState: value => ++stateIndex === 2 ? [selected, value => { selected = value; }] : [value, () => {}] },
    'react-router': { Link: () => null },
    '@/hooks/use-general-promos': { useGeneralPromos: () => ({ data: { data: [promo], meta: { total_pages: 1 } } }), useClaimGeneralPromo: () => mutation },
    '@/hooks/use-customer-profile': { useCustomerProfile: () => ({ data: { phone_verified: true } }) },
    '@/hooks/use-page-title': { usePageTitle() {} },
    '@/services/general-promos': api,
    '@/lib/date': { formatShortCalendarDate: x => x },
    '@/components/ConfirmDialog': { default: Confirm },
    ...Object.fromEntries(['CustomerPageHeader', 'LoadingCircle', 'StateMessage', 'VoucherOutlets'].map(name => [`@/components/${name}`, { default: () => null }])),
  }).default;
  const render = () => { stateIndex = 0; return page({ freeOnly: false }); };
  const button = tree => elements(tree).find(el => el.type === 'button' && el.props.children?.startsWith?.('Klaim'));
  button(render()).props.onClick();
  assert.equal(submits, 0);
  assert.equal(selected.promo_id, 'id');
  const confirmation = elements(render()).find(el => el.type === Confirm);
  assert.match(confirmation.props.message, /50 poin/);
  mutation.error = new api.GeneralClaimError('Unknown', true);
  selected = null;
  assert.equal(button(render()).props.disabled, true);
});

test('general minimum purchase is optional; edit can set, preserve or clear it', () => {
  const empty = values();
  assert.equal(form.validateGeneralPromo(empty), null);
  assert.equal(form.buildPromoPayload(empty).promo_rule_attributes.total_min, null);
  const withMinimum = { ...empty, totalMin: '50000' };
  assert.equal(form.validateGeneralPromo(withMinimum), null);
  const previous = form.buildPromoPayload(withMinimum);
  assert.equal(previous.promo_rule_attributes.total_min, 50000);
  assert.deepEqual(plain(form.diffPromoPayload(previous, form.buildPromoPayload(empty))), {
    promo_rule_attributes: { total_min: 50000 },
  });
  assert.deepEqual(plain(form.diffPromoPayload(previous, previous)), {});
  assert.deepEqual(plain(form.diffPromoPayload(form.buildPromoPayload(empty), previous)), {
    promo_rule_attributes: { total_min: null },
  });
  for (const totalMin of ['-1', 'invalid', 'Infinity']) {
    assert.ok(form.validateGeneralPromo({ ...empty, totalMin }));
  }
});

const detailUtils = load('src/pages/admin_promo/promo-detail-utils.ts');
const editUtils = load('src/pages/admin_promo/promo-edit-utils.ts', {
  './promo-form-utils': form, './promo-detail-utils': detailUtils,
});
const storedGeneral = () => ({
  promo: { promo_id: 'local-id', promo_type: 'general_promo', name: 'Stored promo', goal: 'increase_average_sale',
    user_max_claim: 2, is_free_claim: false, claim_point_cost: 50, start_date: '2026-12-02', end_date: null,
    owner_location_id: 'outlet-id', location_ids: ['outlet-id'] },
  promo_rule: { total_min: 60000, use_promotion_code: true, runchise_promo_rule_id: 99 },
  promo_reward: { discount_amount: '20' }, promo_codes: [],
});
const storedLocations = [{ location_id: 'outlet-id', runchise_id: 77, name: 'Outlet' }];

test('edit mapping preserves paid configuration, zero and null without inferring type from name', () => {
  const detail = storedGeneral();
  const initial = editUtils.toPromoFormValues(detail, storedLocations);
  assert.equal(initial.isFreeClaim, false);
  assert.equal(initial.claimPointCost, '50');
  assert.equal(initial.totalMin, '60000');
  const next = form.buildPromoPayload({ ...initial, totalMin: '0' });
  assert.equal(form.validateGeneralPromo({ ...initial, totalMin: '0' }), null);
  assert.deepEqual(plain(form.diffPromoPayload(next, form.buildPromoPayload(initial))), { promo_rule_attributes: { total_min: 0 } });
  detail.promo.claim_point_cost = 0;
  detail.promo_rule.total_min = null;
  assert.equal(editUtils.toPromoFormValues(detail, storedLocations).claimPointCost, '0');
  assert.equal(editUtils.toPromoFormValues(detail, storedLocations).totalMin, '');
  detail.promo.promo_type = 'loyalty_promo';
  detail.promo.name = 'testing general promo';
  assert.equal(editUtils.toPromoFormValues(detail, storedLocations).promoType, 'loyalty_promo');
});

test('edit submit routes a partial general update to general endpoint and retains false, zero and null', async () => {
  let sent;
  const api = load('src/services/promo.ts', {}, { fetch: async (url, options) => {
    sent = { url, body: JSON.parse(options.body) };
    return { ok: true, json: async () => ({ data: storedGeneral() }) };
  } });
  let pending;
  const component = load('src/pages/admin_promo/EditPromoModal.tsx', {
    './promo-edit-utils': editUtils, './promo-form-utils': form, './promo-detail-utils': detailUtils,
    '@/hooks/use-promos': { usePromo: () => ({ data: storedGeneral() }), useUpdatePromo: () => ({ mutate: args => { pending = api.updatePromo(args); } }) },
    '@/hooks/use-locations': { useLocations: () => ({ data: { locations: storedLocations } }) },
    '@/components/LoadingCircle': { default: () => null }, './PromoCodeGenerator': { default: () => null },
    './PromoFormModal': { default: () => null },
  }).default;
  const rendered = component({ promoId: 'local-id', onClose() {}, onSuccess() {} });
  rendered.props.onSubmit({ ...rendered.props.initialValues, userMaxClaim: '3', totalMin: '', promoType: 'loyalty_promo' });
  await pending;
  assert.equal(sent.url, 'https://example.test/api/promos/general/local-id');
  assert.deepEqual(sent.body, { user_max_claim: 3, promo_rule_attributes: { total_min: null, id: 99 } });
  await api.updatePromo({ promo_id: 'local-id', generalOnly: true, request: { is_free_claim: false, claim_point_cost: 0, promo_rule_attributes: { total_min: null } } });
  assert.deepEqual(sent.body, { is_free_claim: false, claim_point_cost: 0, promo_rule_attributes: { total_min: null } });
  await assert.rejects(api.updatePromo({ promo_id: 'local-id', generalOnly: true, request: { promo_type: 'loyalty_promo' } }));
});

test('category selection → submit → create API keeps General Promo and numeric root claim fields', async () => {
  const states = [];
  let index = 0;
  let pending;
  let sent;
  const api = load('src/services/promo.ts', {}, { fetch: async (url, options) => {
    sent = { url, body: JSON.parse(options.body) }; return { ok: true, json: async () => ({ data: {} }) };
  } });
  const component = load('src/pages/admin_promo/PromoFormModal.tsx', {
    react: { useState: initial => { const slot = index++; if (!(slot in states)) states[slot] = initial; return [states[slot], next => { states[slot] = typeof next === 'function' ? next(states[slot]) : next; }]; } },
    '@/hooks/use-locations': { useLocations: () => ({ data: { locations: [] } }) },
    './ProductSelect': { default: () => null }, './LocationSelect': { default: () => null }, './LocationMultiSelect': { default: () => null },
    './OrderTypeSelect': { default: () => null }, './promo-detail-utils': detailUtils, './promo-form-utils': form,
  }).default;
  const props = { initialValues: { ...values(), promoType: '', isFreeClaim: false, claimPointCost: '50', userMaxClaim: '2' },
    selectCategoryFirst: true, onClose() {}, onSubmit: value => { pending = api.createPromo(form.buildPromoPayload(value)); } };
  const render = () => { index = 0; return component(props); };
  elements(render()).find(el => el.type === 'button' && el.key === 'general_promo').props.onClick();
  elements(render()).find(el => el.type === 'form').props.onSubmit({ preventDefault() {} });
  await pending;
  assert.equal(sent.url, 'https://example.test/api/promos/general');
  assert.equal(sent.body.promo_type, 'general_promo');
  assert.equal(sent.body.user_max_claim, 2);
  assert.equal(sent.body.is_free_claim, false);
  assert.equal(sent.body.claim_point_cost, 50);
  assert.equal(sent.body.promo_rule_attributes.user_max_claim, undefined);
  assert.equal(sent.body.promo_reward_attributes.is_free_claim, undefined);
  assert.throws(() => form.buildPromoPayload({ ...values(), promoType: '' }));
});

test('birthday retains product reward and minimum purchase', () => {
  const payload = form.buildPromoPayload({ ...values(), promoType: 'birthday_promo', totalMin: '60000' });
  assert.equal(payload.promo_type, 'birthday_promo');
  assert.equal(payload.promo_reward_attributes.template, 'get_product');
  assert.deepEqual(plain(payload.promo_reward_attributes.get_product_ids), [123]);
  assert.equal(payload.promo_rule_attributes.total_min, '60000');
});

function freeClaimHarness(rows, { latestRows = rows, totalPages = 1, refetchError = false } = {}) {
  const states = [];
  const refs = [];
  let slot = 0;
  let refSlot = 0;
  let posts = 0;
  let reads = 0;
  const mutation = { isPending: false, mutateAsync: async () => { posts++; }, reset() {} };
  const component = load('src/pages/customer_vouchers/ClaimVoucherList.tsx', {
    react: {
      useState: initial => { const i = slot++; if (!(i in states)) states[i] = initial; return [states[i], value => { states[i] = typeof value === 'function' ? value(states[i]) : value; }]; },
      useRef: initial => { const i = refSlot++; return refs[i] ??= { current: initial }; },
    },
    'react-router': { Link: () => null },
    '@/hooks/use-general-promos': {
      useGeneralPromos: () => ({ data: { data: rows, meta: { total_pages: totalPages } }, refetch: async () => { reads++; return { isError: refetchError, data: { data: latestRows } }; } }),
      useClaimGeneralPromo: () => mutation,
    },
    '@/hooks/use-customer-profile': { useCustomerProfile: () => ({ data: { phone_verified: true } }) },
    '@/hooks/use-page-title': { usePageTitle() {} }, '@/services/general-promos': load('src/services/general-promos.ts'),
    '@/lib/date': { formatShortCalendarDate: x => x },
    ...Object.fromEntries(['CustomerPageHeader', 'ConfirmDialog', 'LoadingCircle', 'StateMessage', 'VoucherOutlets'].map(name => [`@/components/${name}`, { default: () => null }])),
  }).default;
  return { render: () => { slot = 0; refSlot = 0; return component({ freeOnly: true, embedded: true }); }, mutation, posts: () => posts, reads: () => reads };
}
const freePromo = () => ({ promo_id: 'free', name: 'Free discount', is_free_claim: true, points_required: 0, can_claim: true,
  remaining_claims: 2, claimed_count: 1, user_max_claim: 3, location_ids: [], promo_reward: { discount_amount: '20' }, promo_rule: { total_min: '60000' } });
const freeButton = tree => elements(tree).find(el => el.type === 'button' && el.props.children === 'Klaim Gratis');

test('free voucher list filters paid promos, shows minimum and previous claims; pagination remains usable', () => {
  const paid = { ...freePromo(), promo_id: 'paid', name: 'Paid discount', is_free_claim: false, points_required: 50 };
  const tree = freeClaimHarness([freePromo(), paid]).render();
  const serialized = JSON.stringify(tree);
  assert.match(serialized, /Free discount/);
  assert.doesNotMatch(serialized, /Paid discount/);
  assert.match(serialized, /60.000/);
  assert.match(serialized, /Sudah pernah klaim/);
  assert.equal(freeButton(tree).props.disabled, false);
  const emptyPage = freeClaimHarness([paid], { totalPages: 2 }).render();
  assert.equal(elements(emptyPage).find(el => el.type === 'button' && el.props.children === 'Berikutnya').props.disabled, false);
  assert.match(JSON.stringify(emptyPage), /Lanjutkan ke halaman berikutnya/);
});

test('free claim refreshes configuration and double click sends one POST; repeat claims remain allowed', async () => {
  const harness = freeClaimHarness([freePromo()]);
  const button = freeButton(harness.render());
  button.props.onClick(); button.props.onClick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(harness.reads(), 1);
  assert.equal(harness.posts(), 1);
  freeButton(harness.render()).props.onClick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(harness.posts(), 2);
});

test('free claim stops before POST when latest configuration is paid, quota empty, unavailable or GET fails', async () => {
  for (const change of [{ is_free_claim: false, points_required: 50 }, { remaining_claims: 0 }, { can_claim: false }]) {
    const harness = freeClaimHarness([freePromo()], { latestRows: [{ ...freePromo(), ...change }] });
    freeButton(harness.render()).props.onClick();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(harness.posts(), 0);
    assert.ok(elements(harness.render()).some(el => el.props?.role === 'alert'));
  }
  const harness = freeClaimHarness([freePromo()], { refetchError: true });
  freeButton(harness.render()).props.onClick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(harness.posts(), 0);
});

test('free quota exhausted and unavailable have distinct disabled labels; success exposes actual voucher and history', () => {
  for (const [change, label] of [[{ remaining_claims: 0 }, 'Kuota klaim habis'], [{ can_claim: false }, 'Voucher belum tersedia']]) {
    const tree = freeClaimHarness([{ ...freePromo(), ...change }]).render();
    assert.equal(elements(tree).find(el => el.type === 'button' && el.props.children === label).props.disabled, true);
  }
  const harness = freeClaimHarness([freePromo()]);
  assert.doesNotMatch(JSON.stringify(harness.render()), /CLAIMED-CODE/);
  Object.assign(harness.mutation, { isSuccess: true, data: { promo_code: 'CLAIMED-CODE', redeem_transaction_id: 'transaction', points_spent: 0, remaining_points: 100, remaining_claims: 1 } });
  const tree = harness.render();
  assert.match(JSON.stringify(tree), /CLAIMED-CODE/);
  assert.ok(elements(tree).some(el => el.props?.to === '/vouchers/transaction'));
  assert.ok(elements(tree).some(el => el.type === 'button' && el.props.children === 'Salin kode'));
});

test('general voucher name and menu do not require products', () => {
  const helpers = load('src/lib/vouchers.ts');
  const voucher = { redeemed_type: 'general', promo: { name: 'General discount' } };
  assert.equal(helpers.getVoucherMenu(voucher), null);
  assert.equal(helpers.getVoucherName(voucher), 'General discount');
});

test('voucher percentage uses stored reward or shared paginated customer data without guessing', async () => {
  let options;
  let cached;
  const pages = [];
  const hook = load('src/hooks/use-voucher-discount.ts', {
    '@tanstack/react-query': { useQuery: config => { options = config; return { data: cached, isPending: false }; } },
    './use-customer-profile': { useCustomerProfile: () => ({ data: { user_id: 'user' } }) },
    '@/services/general-promos': { getGeneralPromos: async ({ page }) => { pages.push(page); return { data: page === 2 ? [{ promo_id: 'promo', promo_reward: { discount_amount: '20', discount_is_percentage: true } }] : [], meta: { total_pages: 2 } }; } },
  });
  const voucher = { redeemed_type: 'general', promo: { promo_id: 'promo' } };
  assert.equal(hook.useVoucherDiscount(voucher).percentage, null);
  cached = await options.queryFn();
  assert.deepEqual(pages, [1, 2]);
  assert.equal(hook.useVoucherDiscount(voucher).percentage, 20);
  assert.equal(hook.useVoucherDiscount({ ...voucher, promo: { promo_id: 'missing' } }).percentage, null);
  assert.equal(hook.useVoucherDiscount({ ...voucher, promo: { ...voucher.promo, promo_reward: { discount_amount: '15', discount_is_percentage: true } } }).percentage, 15);
  assert.equal(options.enabled, false);
  assert.equal(hook.useVoucherDiscount({ ...voucher, promo: { ...voucher.promo, promo_reward: { discount_amount: '10000', discount_is_percentage: false } } }).percentage, null);
});
