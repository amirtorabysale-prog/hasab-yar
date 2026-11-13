// دادهٔ خود کاربر: خروجی «دادهٔ من»، درخواست حذف حساب و سیاست نگهداری.
//
// خانواده:
//  - خروجی: حساب، عضویت‌ها، نشست‌ها، رویدادهای ورود و گزارش‌های خود کاربر. منفی: رمز، هش، salt،
//    توکن، دادهٔ کاربر دیگر و دادهٔ مالی دفتر در آن نیست.
//  - درخواست حذف: عضو عادی درخواست می‌دهد، دوباره‌اش همان درخواست است، لغو می‌کند. منفی: تنها مالک
//    یک دفتر فعال و مدیر سامانه نمی‌توانند؛ کاربر عادی صندوق درخواست‌ها را نمی‌بیند و تصمیم نمی‌گیرد.
//  - انجام حذف: ورود ناممکن، نام بی‌نام، عضویت و گزارش‌ها پاک، ردیف کاربر برای ارجاع سندها می‌ماند،
//    سند مالی دفتر دست نمی‌خورد. رد درخواست حساب را دست نمی‌زند. تصمیم دوباره «پیدا نشد».
//  - نگهداری: پیوست گزارش بسته‌شدهٔ کهنه پاک می‌شود؛ گزارش باز یا تازه نه.
// دادهٔ آزمون ساختگی است.

import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { removeTempDatabase, tempDatabase } from './helpers/tempPath.js';
import { RETENTION, enforceRetention } from '../server/accountData.js';
import { ensureProblemReportSchema } from '../server/problemReports.js';

const databasePath = tempDatabase('account-data');
process.env.DATABASE_PATH = databasePath;
process.env.ADMIN_USERNAME = 'data-admin';
process.env.ADMIN_PASSWORD = 'Dade-Man-Kontrol-4417';
process.env.PORT = '0';
process.env.MIGRATION_SNAPSHOTS = 'off';
const { server } = await import(`../server/index.js?account-data=${process.pid}`);
if (!server.listening) await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => { server.close(); removeTempDatabase(databasePath); });

async function login(username, password) {
  const response = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
  const body = await response.json().catch(() => ({}));
  return { status: response.status, cookie: response.headers.getSetCookie().map((value) => value.split(';')[0]).filter((value) => !value.startsWith('hy_device=')).join('; '), csrf: body.csrfToken, workspace: body.workspace?.id, userId: body.user?.id };
}
async function call(session, method, path, body) {
  const response = await fetch(base + path, { method, headers: { cookie: session.cookie, 'x-csrf-token': session.csrf, ...(session.workspace ? { 'x-workspace-id': session.workspace } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: response.status, data, text, headers: response.headers };
}

const admin = await login('data-admin', 'Dade-Man-Kontrol-4417');
// پلن رایگان دو عضو دارد؛ این آزمون چند عضو می‌سازد.
assert.equal((await call(admin, 'POST', `/api/commercial/admin/workspaces/${admin.workspace}`, { planId: 'accountant', providerBudgetUsd: 10 })).status, 200);
const LEDGER_SECRET = 'رازمالی۵۵۲۱';
assert.equal((await call(admin, 'POST', '/api/transactions', { transcript: LEDGER_SECRET, transactions: [{ amount: 700_000, type: 'income', category: 'فروش', occurredAt: '2026-11-10T08:00:00.000Z' }] })).status, 201);
async function member(username, role = 'accountant') {
  const temporary = `Movaghat-${role}-ramz-9921`;
  const final = `Daemi-${role}-ramz-4417x`;
  const added = await call(admin, 'POST', '/api/workspace/members', { username, displayName: `کاربر ${username}`, role, temporaryPassword: temporary });
  assert.equal(added.status, 201, JSON.stringify(added.data));
  const first = await login(username, temporary);
  assert.equal((await call(first, 'POST', '/api/auth/password', { currentPassword: temporary, newPassword: final })).status, 204);
  return { ...(await login(username, final)), username, password: final };
}

test('سیاست نگهداری: هر قلم نام و روش دارد و از راه API دیده می‌شود', async () => {
  const result = await call(admin, 'GET', '/api/account/retention');
  assert.equal(result.status, 200);
  assert.deepEqual(result.data.items.map((item) => item.id), RETENTION.map((item) => item.id));
  for (const item of RETENTION) assert.ok(item.label && item.enforced, item.id);
  for (const id of ['sessions', 'security-events', 'voice', 'ledger', 'account', 'receipts', 'offline-audio']) assert.ok(RETENTION.some((item) => item.id === id), id);
});

test('خروجی «دادهٔ من»: دادهٔ خود کاربر، بی رمز و بی دادهٔ دیگران و دفتر', async () => {
  const user = await member('data-member');
  const form = new FormData();
  form.append('description', 'گزارش آزمایشی کاربر برای خروجی');
  const report = await fetch(`${base}/api/problem-reports`, { method: 'POST', headers: { cookie: user.cookie, 'x-csrf-token': user.csrf, 'x-workspace-id': user.workspace }, body: form });
  assert.equal(report.status, 201);
  const result = await call(user, 'GET', '/api/account/my-data');
  assert.equal(result.status, 200);
  assert.match(result.headers.get('content-disposition'), /attachment/);
  assert.equal(result.data.account.username, 'data-member');
  assert.equal(result.data.memberships.length, 1);
  assert.equal(result.data.memberships[0].role, 'accountant');
  assert.ok(result.data.sessions.length >= 1);
  assert.ok(result.data.securityEvents.some((item) => item.type === 'login-success'));
  assert.equal(result.data.problemReports[0].description, 'گزارش آزمایشی کاربر برای خروجی');
  const keys = [];
  const walk = (value) => { if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) { keys.push(key); walk(item); } };
  walk(result.data);
  assert.deepEqual(keys.filter((key) => /password|hash|salt|token|csrf|kdf/i.test(key)), [], 'هیچ فیلد رازی');
  assert.doesNotMatch(result.text, new RegExp(`${user.password}|data-admin|${LEDGER_SECRET}`));
  const events = await call(admin, 'GET', '/api/security/events?type=data-exported');
  assert.equal(events.data.items[0].userId, user.userId);
});

test('درخواست حذف: مالک تنها و مدیر سامانه نمی‌توانند؛ عضو عادی درخواست، تکرار و لغو می‌کند', async () => {
  const blocked = await call(admin, 'POST', '/api/account/deletion-request', { reason: 'آزمون' });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.data.code, 'SYSTEM_ADMIN_ACCOUNT');
  const user = await member('data-leaver', 'viewer');
  const status = await call(user, 'GET', '/api/account/deletion-request');
  assert.deepEqual(status.data, { item: null, blocker: null });
  const requested = await call(user, 'POST', '/api/account/deletion-request', { reason: 'دیگر در این دفتر کار نمی‌کنم' });
  assert.equal(requested.status, 201);
  const again = await call(user, 'POST', '/api/account/deletion-request', { reason: 'دوباره' });
  assert.equal(again.data.item.id, requested.data.item.id, 'درخواست دوم همان اولی');
  assert.equal((await call(user, 'GET', '/api/security/deletion-requests')).status, 403);
  assert.equal((await call(user, 'POST', `/api/security/deletion-requests/${requested.data.item.id}/decide`, { action: 'complete' })).status, 403);
  assert.equal((await call(user, 'DELETE', '/api/account/deletion-request')).status, 204);
  assert.equal((await call(user, 'DELETE', '/api/account/deletion-request')).status, 404);
  assert.equal((await call(admin, 'GET', '/api/security/deletion-requests')).data.items.length, 0);
});

test('مالک تنهای یک دفتر فعال تا گذاشتن مالک دیگر یا بایگانی نمی‌تواند', async () => {
  const office = await call(admin, 'POST', '/api/workspaces', { name: 'دفتر مالک تنها', profileType: 'business' });
  const session = { ...admin, workspace: office.data.workspace.id };
  const temporary = 'Movaghat-malek-ramz-9921';
  assert.equal((await call(session, 'POST', '/api/workspace/members', { username: 'data-sole-owner', role: 'owner', temporaryPassword: temporary })).status, 201);
  assert.equal((await call(session, 'DELETE', `/api/workspace/members/${admin.userId}`)).status, 204);
  const first = await login('data-sole-owner', temporary);
  assert.equal((await call(first, 'POST', '/api/auth/password', { currentPassword: temporary, newPassword: 'Daemi-malek-ramz-4417x' })).status, 204);
  const owner = await login('data-sole-owner', 'Daemi-malek-ramz-4417x');
  const blocked = await call(owner, 'POST', '/api/account/deletion-request', {});
  assert.equal(blocked.status, 409);
  assert.equal(blocked.data.code, 'SOLE_OWNER');
  assert.match(blocked.data.message, /دفتر مالک تنها/);
});

test('انجام حذف: ورود ناممکن، هویت بی‌نام، عضویت و گزارش پاک، دفتر مالی دست‌نخورده؛ رد حساب را نگه می‌دارد', async () => {
  const leaver = await member('data-erase-me', 'accountant');
  const form = new FormData();
  form.append('description', 'گزارشی که باید با حساب پاک شود');
  await fetch(`${base}/api/problem-reports`, { method: 'POST', headers: { cookie: leaver.cookie, 'x-csrf-token': leaver.csrf, 'x-workspace-id': leaver.workspace }, body: form });
  const requested = await call(leaver, 'POST', '/api/account/deletion-request', { reason: 'حذف کامل' });
  const inbox = await call(admin, 'GET', '/api/security/deletion-requests');
  assert.equal(inbox.data.items.find((item) => item.id === requested.data.item.id).username, 'data-erase-me');
  assert.equal((await call(admin, 'POST', `/api/security/deletion-requests/${requested.data.item.id}/decide`, { action: 'nonsense' })).status, 400);
  const done = await call(admin, 'POST', `/api/security/deletion-requests/${requested.data.item.id}/decide`, { action: 'complete', note: 'انجام شد' });
  assert.equal(done.status, 200, JSON.stringify(done.data));
  assert.equal((await call(admin, 'POST', `/api/security/deletion-requests/${requested.data.item.id}/decide`, { action: 'complete' })).status, 404, 'تصمیم دوباره');

  assert.equal((await login('data-erase-me', leaver.password)).status, 401, 'ورود ناممکن');
  assert.equal((await call(leaver, 'GET', '/api/transactions')).status, 401, 'نشست قبلی بسته');
  const members = await call(admin, 'GET', '/api/workspace/members');
  assert.equal(members.data.items.some((item) => item.id === leaver.userId), false);
  const control = new DatabaseSync(databasePath);
  try {
    const row = control.prepare('SELECT username,display_name AS displayName FROM users WHERE id=?').get(leaver.userId);
    assert.match(row.username, /^deleted-[0-9a-f]{12}$/, 'ردیف می‌ماند، بی‌نام');
    assert.equal(row.displayName, 'کاربر حذف‌شده');
    assert.equal(control.prepare('SELECT COUNT(*) AS count FROM problem_reports WHERE user_id=?').get(leaver.userId).count, 0);
    assert.equal(control.prepare("SELECT COUNT(*) AS count FROM transactions WHERE raw_text=?").get(LEDGER_SECRET).count, 1, 'دفتر مالی دست نخورد');
  } finally { control.close(); }
  assert.ok((await call(admin, 'GET', '/api/security/events?type=account-deleted')).data.items.some((item) => item.detail.targetUserId === leaver.userId));

  const stays = await member('data-rejected', 'viewer');
  const second = await call(stays, 'POST', '/api/account/deletion-request', {});
  assert.equal((await call(admin, 'POST', `/api/security/deletion-requests/${second.data.item.id}/decide`, { action: 'reject', note: 'اشتباهی' })).status, 200);
  assert.equal((await login('data-rejected', stays.password)).status, 200, 'حساب سر جایش');
});

test('نگهداری: پیوست گزارش بسته‌شدهٔ کهنه پاک می‌شود؛ باز یا تازه نه', () => {
  const database = new DatabaseSync(':memory:');
  ensureProblemReportSchema(database);
  const insert = database.prepare('INSERT INTO problem_reports (id,user_id,description,audio,audio_type,image,image_type,status,updated_at) VALUES (?,?,?,?,?,?,?,?,?)');
  const blob = Buffer.from('bytes');
  insert.run('old-closed', 'u', 'x', blob, 'audio/webm', blob, 'image/png', 'resolved', '2026-06-01 08:00:00');
  insert.run('old-wontfix', 'u', 'x', blob, 'audio/webm', null, null, 'wont-fix', '2026-06-01 08:00:00');
  insert.run('old-open', 'u', 'x', blob, 'audio/webm', null, null, 'in-progress', '2026-06-01 08:00:00');
  insert.run('new-closed', 'u', 'x', blob, 'audio/webm', null, null, 'resolved', '2026-11-01 08:00:00');
  assert.deepEqual(enforceRetention(database, new Date('2026-11-13T08:00:00Z')), { reportAttachments: 2 });
  const has = (id) => Boolean(database.prepare('SELECT audio IS NOT NULL AS has FROM problem_reports WHERE id=?').get(id).has);
  assert.deepEqual([has('old-closed'), has('old-wontfix'), has('old-open'), has('new-closed')], [false, false, true, true]);
  assert.equal(database.prepare("SELECT description FROM problem_reports WHERE id='old-closed'").get().description, 'x', 'متن گزارش می‌ماند');
  assert.deepEqual(enforceRetention(database, new Date('2026-11-13T08:00:00Z')), { reportAttachments: 0 });
});
