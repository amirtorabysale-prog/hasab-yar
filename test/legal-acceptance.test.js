// پذیرش نسخه‌دار شرایط استفاده.
//
// خانواده:
//  - منتشرنشده (وضعیت امروز): کاربر عادی سندی نمی‌بیند و هیچ دروازه‌ای نیست؛ مدیر سامانه پیش‌نویس و
//    موانع انتشار را می‌بیند؛ پذیرفتن پیش‌نویس رد می‌شود.
//  - `published: true` بی مشخصات کسب‌وکار یا با بند نیازمند نظر حقوقی، منتشرشده شمرده نمی‌شود.
//  - منتشرشده: تا پذیرش، هر نوشتن ۴۰۳ می‌گیرد؛ خواندن، خروج، دادهٔ خود کاربر و خود پذیرش بازند.
//    پذیرش با نسخهٔ نادرست رد؛ پذیرش درست زمان و نسخه را ثبت می‌کند و دروازه باز می‌شود.
//  - نسخهٔ تازه: پذیرش قبلی می‌ماند، ولی دوباره پذیرش خواسته می‌شود.
// دادهٔ آزمون ساختگی است.

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { removeTempDatabase, tempDatabase } from './helpers/tempPath.js';
import { LEGAL, legalReadiness } from '../shared/legal.js';
import { acceptanceStatus, currentLegal, ensureLegalSchema, legalIsLive, listAcceptances, openBeforeAcceptance, recordAcceptance } from '../server/legal.js';

const published = (overrides = {}) => ({
  ...LEGAL, published: true, version: 'v1',
  business: { ...LEGAL.business, legalName: 'شرکت آزمون', supportEmail: 'support@example.test' },
  sections: LEGAL.sections.map((section) => ({ ...section, needsLegalReview: false })), ...overrides,
});

test('متن امروز پیش‌نویس است و موانع انتشارش گفته می‌شود', () => {
  assert.equal(LEGAL.published, false);
  assert.equal(legalIsLive(), false);
  const missing = legalReadiness();
  assert.ok(missing.some((item) => item.includes('نام حقوقی')));
  assert.ok(missing.some((item) => item.includes('راه تماس')));
  assert.ok(missing.some((item) => item.includes('نظر حقوقی')));
  assert.equal(currentLegal({ NODE_ENV: 'production', LEGAL_TEST_PUBLISH: '1' }), LEGAL, 'شاخهٔ آزمون در production اجرا نمی‌شود');
});

test('published بی مشخصات کسب‌وکار یا با بند بازبینی‌نشده، منتشرشده نیست', () => {
  assert.equal(legalIsLive({ ...LEGAL, published: true }), false);
  assert.equal(legalIsLive(published({ business: { ...LEGAL.business } })), false);
  assert.equal(legalIsLive(published({ sections: LEGAL.sections })), false);
  assert.equal(legalIsLive(published()), true);
});

test('پذیرش: نسخهٔ نادرست رد، درست ثبت، تکرار بی‌اثر، نسخهٔ تازه دوباره خواسته می‌شود', () => {
  const database = new DatabaseSync(':memory:');
  ensureLegalSchema(database);
  const v1 = published();
  assert.equal(acceptanceStatus(database, 'u1', v1).required, true);
  assert.throws(() => recordAcceptance(database, 'u1', 'old', { legal: v1 }), (error) => error.code === 'TERMS_VERSION_MISMATCH');
  assert.throws(() => recordAcceptance(database, 'u1', LEGAL.version, { legal: LEGAL }), (error) => error.code === 'TERMS_NOT_PUBLISHED');
  const first = recordAcceptance(database, 'u1', 'v1', { legal: v1, network: 'abcdef0123456789zzzz' }, new Date('2026-11-13T08:00:00Z'));
  assert.deepEqual(first, { version: 'v1', published: true, accepted: true, acceptedAt: '2026-11-13T08:00:00.000Z', required: false });
  recordAcceptance(database, 'u1', 'v1', { legal: v1 }, new Date('2026-12-01T08:00:00Z'));
  assert.equal(acceptanceStatus(database, 'u1', v1).acceptedAt, '2026-11-13T08:00:00.000Z', 'زمان پذیرش اول می‌ماند');
  assert.equal(acceptanceStatus(database, 'u2', v1).required, true, 'کاربر دیگر جداست');
  const v2 = published({ version: 'v2' });
  assert.equal(acceptanceStatus(database, 'u1', v2).required, true);
  recordAcceptance(database, 'u1', 'v2', { legal: v2 }, new Date('2026-12-02T08:00:00Z'));
  assert.deepEqual(listAcceptances(database, 'u1').map((row) => row.version), ['v1', 'v2'], 'پذیرش قبلی پاک نمی‌شود');
  assert.equal(database.prepare("SELECT network FROM legal_acceptances WHERE version='v1'").get().network.length, 16);
});

test('مسیرهای باز پیش از پذیرش: خود شرایط، ورود و خروج، دادهٔ خود کاربر', () => {
  for (const path of ['/legal', '/legal/accept', '/auth/logout', '/auth/password', '/account/my-data', '/account/deletion-request']) assert.equal(openBeforeAcceptance(path), true, path);
  for (const path of ['/transactions', '/workspace/members', '/legalize', '/accounting/journal']) assert.equal(openBeforeAcceptance(path), false, path);
});

async function withServer(env, run) {
  const databasePath = tempDatabase('legal');
  const child = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, PORT: '0', NODE_ENV: 'test', DATABASE_PATH: databasePath, ADMIN_USERNAME: 'legal-admin', ADMIN_PASSWORD: 'Sharayet-Estefade-4417', MIGRATION_SNAPSHOTS: 'off', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    const port = await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error(`سرور بالا نیامد: ${output}`)), 30_000);
      child.stdout.on('data', (chunk) => { output += chunk; const match = output.match(/listening on port (\d+)/); if (match) { clearTimeout(timer); resolve(Number(match[1])); } });
      child.stderr.on('data', (chunk) => { output += chunk; });
    });
    const base = `http://127.0.0.1:${port}`;
    const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'legal-admin', password: 'Sharayet-Estefade-4417' }) });
    const body = await login.json();
    const session = { cookie: login.headers.getSetCookie().map((value) => value.split(';')[0]).join('; '), csrf: body.csrfToken };
    const call = async (method, path, payload) => {
      const response = await fetch(base + path, { method, headers: { cookie: session.cookie, 'x-csrf-token': session.csrf, ...(payload ? { 'content-type': 'application/json' } : {}) }, ...(payload ? { body: JSON.stringify(payload) } : {}) });
      return { status: response.status, data: await response.json().catch(() => null) };
    };
    await run(call);
  } finally { child.kill(); removeTempDatabase(databasePath); }
}

const sale = { transcript: 'فروش آزمون شرایط', transactions: [{ amount: 500_000, type: 'income', category: 'فروش', occurredAt: '2026-11-10T08:00:00.000Z' }] };

test('از راه HTTP، منتشرنشده: بی دروازه؛ مدیر سامانه پیش‌نویس و موانع را می‌بیند؛ پذیرفتنش رد می‌شود', async () => {
  await withServer({}, async (call) => {
    const legal = await call('GET', '/api/legal');
    assert.equal(legal.data.status.required, false);
    assert.equal(legal.data.document.draft, true);
    assert.ok(legal.data.readiness.length >= 3);
    assert.equal((await call('POST', '/api/transactions', sale)).status, 201, 'هیچ دروازه‌ای');
    const accept = await call('POST', '/api/legal/accept', { version: legal.data.document.version });
    assert.equal(accept.status, 409);
    assert.equal(accept.data.code, 'TERMS_NOT_PUBLISHED');
  });
});

test('از راه HTTP، منتشرشده: تا پذیرش نوشتن بسته و خواندن باز است؛ پس از پذیرش باز می‌شود', async () => {
  await withServer({ LEGAL_TEST_PUBLISH: '1' }, async (call) => {
    const legal = await call('GET', '/api/legal');
    assert.equal(legal.data.status.required, true);
    assert.equal(legal.data.document.draft, false);
    const blocked = await call('POST', '/api/transactions', sale);
    assert.equal(blocked.status, 403);
    assert.equal(blocked.data.code, 'TERMS_ACCEPTANCE_REQUIRED');
    assert.equal((await call('GET', '/api/transactions')).status, 200, 'خواندن باز');
    assert.equal((await call('GET', '/api/account/my-data')).status, 200, 'دادهٔ خود کاربر باز');
    assert.equal((await call('POST', '/api/legal/accept', { version: 'wrong' })).data.code, 'TERMS_VERSION_MISMATCH');
    const accepted = await call('POST', '/api/legal/accept', { version: legal.data.document.version });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.data.status.required, false);
    assert.ok(accepted.data.status.acceptedAt);
    assert.equal((await call('POST', '/api/transactions', sale)).status, 201);
    const mine = await call('GET', '/api/account/my-data');
    assert.deepEqual(mine.data.termsAcceptances.map((row) => row.version), [legal.data.document.version]);
    assert.ok((await call('GET', '/api/security/events?type=terms-accepted')).data.items.length === 1);
  });
});
