// جدایی دفترها: کاربر دفتر الف به هیچ دادهٔ دفتر ب نمی‌رسد.
//
// خانواده:
//  - راه رسیدن به دفتر: سرآیند `X-Workspace-Id`، querystring `?workspace=` و کوکی `hy_workspace`.
//    سرآیند و querystring به دفتر دیگران ۴۰۳ می‌گیرند؛ کوکی کهنه به دفتر خود کاربر برمی‌گردد.
//  - همهٔ مسیرها: فهرست از خود Express خوانده می‌شود (`scripts/route-map.mjs`)، پس مسیر تازه
//    خودکار در این آزمون است. هر مسیر پس از ورود، با شناسهٔ دفتر ب، ۴۰۳ WORKSPACE_FORBIDDEN.
//  - شناسه‌های دفتر ب در دفتر خود: تراکنش، درخواست تأیید و … در فایل دیتابیس دفتر خودشان‌اند؛
//    همان شناسه در دفتر الف «پیدا نشد» است و دادهٔ ب را تغییر نمی‌دهد.
//  - مسیرهای پایگاه کنترل که شناسهٔ دفتر یا کاربر را در نشانی دارند: نام، بایگانی و بازگرداندن
//    دفتر ب؛ نقش و حذف عضو ب؛ پلن تجاری؛ نشست ب؛ پیوست گزارش مشکل ب.
//  - فهرست‌ها: میز کار، فهرست دفترها و جست‌وجو هرگز نام یا دادهٔ دفتر ب را نشان نمی‌دهند.
//  - افزودن کاربر موجود: مالک الف می‌تواند حسابدار ب را به دفتر خودش دعوت کند (کار عادی
//    دفتر حسابداری)، ولی نام نمایشی او را در کل سامانه عوض نمی‌کند. از ۲۶ آبان ۱۴۰۵ این دعوت
//    است، نه عضویت؛ خانوادهٔ کاملش در `account-creation-family.test.js`.
//  - رویدادهای سامانه (تغییر رمز) و رویداد نام و بایگانی دفتر در دفتر کار دفتر دیگری نمی‌نشینند.
// دادهٔ آزمون ساختگی است.

import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { dirname, join } from 'node:path';
import { removeTempDatabase, tempDatabase } from './helpers/tempPath.js';

const databasePath = tempDatabase('workspace-isolation');
process.env.DATABASE_PATH = databasePath;
process.env.ADMIN_USERNAME = 'isolation-admin';
process.env.ADMIN_PASSWORD = 'Kontrol-Daftar-Pass-4417';
process.env.PORT = '0';
process.env.MIGRATION_SNAPSHOTS = 'off';
process.env.RATE_LIMIT_USER_PER_MINUTE = '100000';
process.env.RATE_LIMIT_USER_MUTATIONS_PER_MINUTE = '100000';
process.env.RATE_LIMIT_ANONYMOUS_PER_MINUTE = '100000';

const { app, server } = await import(`../server/index.js?isolation=${process.pid}`);
if (!server.listening) await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}`;

test.after(() => { server.close(); removeTempDatabase(databasePath); });

async function login(username, password) {
  const response = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
  assert.equal(response.status, 200, `ورود ${username}`);
  const body = await response.json();
  return { cookie: response.headers.getSetCookie().map((value) => value.split(';')[0]).filter((value) => !value.startsWith('hy_device=')).join('; '), csrf: body.csrfToken, workspace: body.workspace?.id, userId: body.user.id };
}

async function call(session, method, path, body, { headers = {}, workspace = session.workspace } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { cookie: session.cookie, 'x-csrf-token': session.csrf, ...(workspace ? { 'x-workspace-id': workspace } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  let data = text;
  try { data = text ? JSON.parse(text) : null; } catch { /* فایل یا متن */ }
  return { status: response.status, data, text };
}

// ── آماده‌سازی: دو دفتر با دو مالک جدا ──────────────────────────────────────────
const admin = await login('isolation-admin', 'Kontrol-Daftar-Pass-4417');
async function officeWithOwner(name, username) {
  const created = await call(admin, 'POST', '/api/workspaces', { name, profileType: 'business' });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const workspaceId = created.data.workspace.id;
  const temporary = `Temp-${name.length}-movaghat-9921`;
  const member = await call(admin, 'POST', '/api/workspace/members', { username, displayName: `مالک ${name}`, role: 'owner', temporaryPassword: temporary }, { workspace: workspaceId });
  assert.equal(member.status, 201, JSON.stringify(member.data));
  const first = await login(username, temporary);
  const final = `Final-${name.length}-daemi-4417`;
  assert.equal((await call(first, 'POST', '/api/auth/password', { currentPassword: temporary, newPassword: final })).status, 204);
  const session = await login(username, final);
  assert.equal(session.workspace, workspaceId, 'تنها دفتر کاربر');
  return { ...session, workspaceId, name };
}
const officeA = await officeWithOwner('دفتر الف آزمون', 'owner-alef');
const officeB = await officeWithOwner('دفتر ب آزمون', 'owner-be');

const SECRET = 'رازدفترب۷۷۴۱';
const seeded = await call(officeB, 'POST', '/api/transactions', { transcript: SECRET, transactions: [{ amount: 4_400_000, type: 'income', category: 'فروش', occurredAt: '2026-11-10T08:00:00.000Z', note: SECRET }] });
assert.equal(seeded.status, 201, JSON.stringify(seeded.data));
const secretTransactionId = seeded.data.ids[0];

// ── همهٔ مسیرها ─────────────────────────────────────────────────────────────────

const PRE_AUTH = new Set(['GET /api/health', 'GET /api/auth/status', 'POST /api/auth/login']);
const routes = [];
for (const layer of app.router.stack) {
  if (!layer.route || typeof layer.route.path !== 'string' || !layer.route.path.startsWith('/api/')) continue;
  for (const method of Object.keys(layer.route.methods)) routes.push({ method: method.toUpperCase(), path: layer.route.path });
}

test('فهرست مسیرها از Express خوانده شد و بزرگ است', () => {
  assert.ok(routes.length > 250, `${routes.length} مسیر`);
});

test('هر مسیر پس از ورود، با سرآیند دفتر دیگری ۴۰۳ می‌گیرد', async () => {
  const leaks = [];
  for (const route of routes) {
    if (PRE_AUTH.has(`${route.method} ${route.path}`)) continue;
    const path = route.path.replace(/:(\w+)/g, (_, name) => (name.toLowerCase().includes('workspace') ? officeB.workspaceId : `probe-${name}`));
    const body = ['GET', 'HEAD', 'DELETE'].includes(route.method) ? undefined : {};
    const result = await call(officeA, route.method, path, body, { workspace: officeB.workspaceId });
    if (result.status !== 403 || result.data?.code !== 'WORKSPACE_FORBIDDEN') leaks.push(`${route.method} ${route.path} → ${result.status} ${result.data?.code || ''}`);
    if (result.text.includes(SECRET)) leaks.push(`${route.method} ${route.path} متن دفتر ب را برگرداند`);
  }
  assert.deepEqual(leaks, []);
});

test('هر مسیر GET با ?workspace= دفتر دیگری هم ۴۰۳ می‌گیرد (وقتی سرآیند نیست)', async () => {
  const leaks = [];
  for (const route of routes.filter((item) => item.method === 'GET' && !PRE_AUTH.has(`GET ${item.path}`))) {
    const path = route.path.replace(/:(\w+)/g, (_, name) => `probe-${name}`);
    const result = await call(officeA, 'GET', `${path}${path.includes('?') ? '&' : '?'}workspace=${encodeURIComponent(officeB.workspaceId)}`, undefined, { workspace: '' });
    if (result.status !== 403) leaks.push(`GET ${route.path} → ${result.status}`);
  }
  assert.deepEqual(leaks, []);
});

test('کوکی دفتر دیگری به دفتر خود کاربر برمی‌گردد و دادهٔ ب را نشان نمی‌دهد', async () => {
  const session = { ...officeA, cookie: `${officeA.cookie}; hy_workspace=${officeB.workspaceId}` };
  const listed = await call(session, 'GET', `/api/transactions?query=${encodeURIComponent(SECRET)}`, undefined, { workspace: '' });
  assert.equal(listed.status, 200);
  assert.equal(listed.data.items.length, 0);
  assert.doesNotMatch(listed.text, new RegExp(SECRET));
  const boot = await call(session, 'GET', '/api/bootstrap', undefined, { workspace: '' });
  assert.equal(boot.status, 200);
  assert.doesNotMatch(boot.text, new RegExp(SECRET));
});

test('شناسهٔ دادهٔ دفتر ب در دفتر الف «پیدا نشد» است و دادهٔ ب دست نمی‌خورد', async () => {
  const edit = await call(officeA, 'PUT', `/api/transactions/${secretTransactionId}`, { amount: 1, note: 'دست‌کاری' });
  assert.equal(edit.status, 404);
  const remove = await call(officeA, 'DELETE', `/api/transactions/${secretTransactionId}`);
  assert.equal(remove.status, 404);
  const still = await call(officeB, 'GET', `/api/transactions?query=${encodeURIComponent(SECRET)}`);
  assert.equal(still.data.items.length, 1);
  assert.equal(still.data.items[0].amount, 4_400_000);
});

test('مسیرهای کنترل با شناسهٔ دفتر یا کاربر ب: پیدا نشد یا اجازه نیست', async () => {
  assert.equal((await call(officeA, 'PUT', `/api/workspaces/${officeB.workspaceId}`, { name: 'ربوده شد' })).status, 404);
  assert.equal((await call(officeA, 'POST', `/api/workspaces/${officeB.workspaceId}/archive`, {})).status, 404);
  assert.equal((await call(officeA, 'POST', `/api/workspaces/${officeB.workspaceId}/restore`, {})).status, 404);
  assert.equal((await call(officeA, 'PUT', `/api/workspace/members/${officeB.userId}`, { role: 'viewer' })).status, 404);
  assert.equal((await call(officeA, 'DELETE', `/api/workspace/members/${officeB.userId}`)).status, 404);
  assert.equal((await call(officeA, 'POST', `/api/commercial/admin/workspaces/${officeB.workspaceId}`, { planId: 'pro' })).status, 403);
  const sessionsOfB = await call(officeB, 'GET', '/api/auth/sessions');
  const bSession = sessionsOfB.data.items[0].id;
  assert.equal((await call(officeA, 'DELETE', `/api/auth/sessions/${bSession}`)).status, 404);
  assert.ok((await call(officeB, 'GET', '/api/auth/sessions')).data.items.some((item) => item.id === bSession), 'نشست ب باز ماند');
  const names = await call(officeB, 'GET', '/api/workspaces');
  assert.ok(names.data.workspaces.some((item) => item.name === officeB.name), 'نام ب عوض نشد');
});

test('فهرست‌های بین‌دفتری فقط دفترهای خود کاربر را دارند', async () => {
  const portfolio = await call(officeA, 'GET', '/api/firm/portfolio');
  assert.equal(portfolio.status, 200);
  assert.doesNotMatch(portfolio.text, new RegExp(officeB.name));
  assert.doesNotMatch(portfolio.text, new RegExp(officeB.workspaceId));
  const workspaces = await call(officeA, 'GET', '/api/workspaces');
  assert.deepEqual(workspaces.data.workspaces.map((item) => item.id), [officeA.workspaceId]);
  assert.equal((await call(officeA, 'GET', '/api/pilot/portfolio')).status, 403, 'فقط مدیر سامانه');
  assert.equal((await call(officeA, 'GET', '/api/security/events')).status, 403);
  assert.equal((await call(officeA, 'GET', '/api/problem-reports')).data.items?.length ?? 0, 0);
});

test('افزودن کاربر موجود: دعوت می‌شود، ولی نام نمایشی او در کل سامانه عوض نمی‌شود', async () => {
  // سقف اعضای پلن رایگان دو نفر است (مدیر سامانه و مالک الف)؛ پلن دفتر حسابداری جا دارد.
  assert.equal((await call(admin, 'POST', `/api/commercial/admin/workspaces/${officeA.workspaceId}`, { planId: 'accountant', providerBudgetUsd: 10 })).status, 200);
  const before = (await call(officeB, 'GET', '/api/workspace/members')).data.items.find((item) => item.id === officeB.userId).displayName;
  const added = await call(officeA, 'POST', '/api/workspace/members', { username: 'owner-be', displayName: 'پشتیبان حساب‌یار', role: 'viewer' });
  assert.equal(added.status, 201, JSON.stringify(added.data));
  const after = (await call(officeB, 'GET', '/api/workspace/members')).data.items.find((item) => item.id === officeB.userId).displayName;
  assert.equal(after, before);
  // عضویت در الف به ب چیزی از الف نمی‌دهد جز خود الف، و به الف چیزی از ب نمی‌دهد.
  assert.equal((await call(officeA, 'GET', '/api/transactions', undefined, { workspace: officeB.workspaceId })).status, 403);
  assert.equal((await call(officeA, 'DELETE', `/api/workspace/members/${officeB.userId}`)).status, 204, 'مالک الف عضو خودش را برمی‌دارد');
});

test('رویداد سامانه و رویداد دفتر در دفتر کار دفتر دیگری نمی‌نشینند', async () => {
  assert.equal((await call(officeA, 'PUT', `/api/workspaces/${officeA.workspaceId}`, { name: 'دفتر الف نام تازه' })).status, 200);
  const control = new DatabaseSync(databasePath);
  const workspaceFile = (id) => new DatabaseSync(join(dirname(databasePath), 'workspaces', `${id}.sqlite`));
  try {
    const controlActions = control.prepare('SELECT action,payload FROM audit_log').all();
    assert.equal(controlActions.some((row) => row.action === 'password-change'), false, 'تغییر رمز در دفتر کار دفتر اصلی نیست');
    assert.equal(controlActions.some((row) => /دفتر الف/.test(row.payload)), false, 'نام دفتر الف در دفتر اصلی نیست');
    const ownAudit = workspaceFile(officeA.workspaceId);
    assert.ok(ownAudit.prepare("SELECT COUNT(*) AS count FROM audit_log WHERE action='rename'").get().count >= 1, 'در دفتر کار خود الف');
    ownAudit.close();
    const otherAudit = workspaceFile(officeB.workspaceId);
    assert.equal(otherAudit.prepare("SELECT COUNT(*) AS count FROM audit_log WHERE payload LIKE '%دفتر الف%'").get().count, 0);
    otherAudit.close();
  } finally { control.close(); }
});
