// ویرایش هم‌زمان: دومی بر پایهٔ نسخهٔ کهنه روی کار اولی نمی‌نویسد.
//
// خانواده: دو نفر یک تراکنش را باز کرده‌اند؛ اولی ذخیره می‌کند، دومی با نسخهٔ قبلی ۴۰۹ می‌گیرد و
// هیچ چیز نوشته نمی‌شود. منفی: نسخهٔ تازه می‌گذرد؛ بدنهٔ بی updatedAt (اسکریپت) رفتار قبلی را
// دارد؛ ردیفی که هرگز ویرایش نشده سنجیده نمی‌شود؛ مسیرهای بیرون از فهرست دست نمی‌خورند.

import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { removeTempDatabase, tempDatabase } from './helpers/tempPath.js';
import { staleEditTarget } from '../server/staleEdit.js';

const databasePath = tempDatabase('stale-edit');
process.env.DATABASE_PATH = databasePath;
process.env.ADMIN_USERNAME = 'stale-owner';
process.env.ADMIN_PASSWORD = 'Noskhe-Kohne-Strong-7731';
process.env.PORT = '0';
process.env.MIGRATION_SNAPSHOTS = 'off';
const { server } = await import(`../server/index.js?stale-edit=${process.pid}`);
if (!server.listening) await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => { server.close(); removeTempDatabase(databasePath); });

const loginResponse = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'stale-owner', password: 'Noskhe-Kohne-Strong-7731' }) });
const loginBody = await loginResponse.json();
const session = { cookie: loginResponse.headers.getSetCookie().map((value) => value.split(';')[0]).join('; '), csrf: loginBody.csrfToken };
const call = async (method, path, body) => {
  const response = await fetch(base + path, { method, headers: { cookie: session.cookie, 'x-csrf-token': session.csrf, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json().catch(() => null) };
};
const find = async (text) => (await call('GET', `/api/transactions?query=${encodeURIComponent(text)}`)).data.items[0];

test('PUT تراکنش در فهرست است؛ زیرمسیرها و روش‌های دیگر نه', () => {
  assert.deepEqual(staleEditTarget('PUT', '/transactions/abc'), { table: 'transactions', id: 'abc' });
  assert.equal(staleEditTarget('POST', '/transactions/abc'), null);
  assert.equal(staleEditTarget('PUT', '/transactions/abc/correct'), null);
  assert.equal(staleEditTarget('PUT', '/contacts/abc'), null);
});

test('دو نفر یک تراکنش را باز کرده‌اند: دومی ۴۰۹ می‌گیرد و چیزی نوشته نمی‌شود', async () => {
  const created = await call('POST', '/api/transactions', { transcript: 'فروش نسخه‌دار', transactions: [{ amount: 900_000, type: 'income', category: 'فروش', occurredAt: '2026-11-10T08:00:00.000Z' }] });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  // ردیفی که هرگز ویرایش نشده سنجیده نمی‌شود.
  const fresh = await find('فروش نسخه‌دار');
  assert.ok('updatedAt' in fresh, 'فهرست نسخه را برمی‌گرداند');
  const first = await call('PUT', `/api/transactions/${fresh.id}`, { ...fresh, note: 'ویرایش صفر' });
  assert.equal(first.status, 200, JSON.stringify(first.data));

  const opened = await find('فروش نسخه‌دار');
  assert.ok(opened.updatedAt);
  const seenByA = { ...opened };
  const seenByB = { ...opened };
  const saveA = await call('PUT', `/api/transactions/${opened.id}`, { ...seenByA, amount: 950_000 });
  assert.equal(saveA.status, 200, JSON.stringify(saveA.data));
  const saveB = await call('PUT', `/api/transactions/${opened.id}`, { ...seenByB, amount: 100_000 });
  assert.equal(saveB.status, 409);
  assert.equal(saveB.data.code, 'STALE_EDIT');
  assert.equal(saveB.data.details.expectedUpdatedAt, opened.updatedAt);
  assert.equal((await find('فروش نسخه‌دار')).amount, 950_000, 'کار اولی سر جایش');

  const latest = await find('فروش نسخه‌دار');
  assert.equal((await call('PUT', `/api/transactions/${latest.id}`, { ...latest, amount: 960_000 })).status, 200, 'با نسخهٔ تازه می‌گذرد');
  const { updatedAt, ...withoutVersion } = await find('فروش نسخه‌دار');
  assert.ok(updatedAt);
  assert.equal((await call('PUT', `/api/transactions/${latest.id}`, { ...withoutVersion, amount: 970_000 })).status, 200, 'بی نسخه رفتار قبلی');
});

// حساب (صندوق و بانک): فرم ویرایش کل حساب را با ماندهٔ اول دوره پس می‌فرستد (AccountEditor).
// شخص، کالا و تعهد در رابط فرم ویرایش کامل ندارند و در فهرست نیستند.
test('فهرست: حساب هست؛ شخص، کالا و تعهد نه', () => {
  assert.deepEqual(staleEditTarget('PUT', '/accounts/bank-1'), { table: 'accounts', id: 'bank-1' });
  assert.equal(staleEditTarget('POST', '/accounts'), null);
  for (const path of ['/contacts/a', '/products/a', '/obligations/a']) assert.equal(staleEditTarget('PUT', path), null, path);
});

test('حساب: دو نفر یک حساب را باز کرده‌اند؛ دومی ۴۰۹ می‌گیرد، حتی در همان ثانیه', async () => {
  const created = await call('POST', '/api/accounts', { name: 'جاری ملت آزمون نسخه', kind: 'bank', bankId: 'mellat', openingBalance: 0 });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const account = async () => (await call('GET', '/api/accounts')).data.items.find((item) => item.name.includes('آزمون نسخه'));
  const opened = await account();
  assert.ok(opened.updatedAt, 'فهرست حساب‌ها نسخه را برمی‌گرداند');
  // A و B هم‌زمان فرم را باز کرده‌اند؛ دو ذخیره پشت‌سرهم و بی‌فاصله (همان ثانیه).
  const saveA = await call('PUT', `/api/accounts/${opened.id}`, { ...opened, name: 'جاری ملت آزمون نسخه الف' });
  assert.equal(saveA.status, 200, JSON.stringify(saveA.data));
  const saveB = await call('PUT', `/api/accounts/${opened.id}`, { ...opened, name: 'جاری ملت آزمون نسخه ب', openingBalance: 5_000_000 });
  assert.equal(saveB.status, 409, JSON.stringify(saveB.data));
  assert.equal(saveB.data.code, 'STALE_EDIT');
  const after = await account();
  assert.equal(after.name, 'جاری ملت آزمون نسخه الف', 'کار اولی سر جایش');
  assert.equal(after.openingBalance, 0, 'مانده اول دورهٔ دومی نوشته نشد');
  // با نسخهٔ تازه می‌گذرد؛ بی نسخه (اسکریپت) رفتار قبلی.
  assert.equal((await call('PUT', `/api/accounts/${after.id}`, { ...after, name: 'جاری ملت آزمون نسخه پ' })).status, 200);
  const { updatedAt, ...withoutVersion } = await account();
  assert.ok(updatedAt);
  assert.equal((await call('PUT', `/api/accounts/${after.id}`, { ...withoutVersion, name: 'جاری ملت آزمون نسخه ت' })).status, 200);
});
