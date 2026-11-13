// سخت‌سازی امنیتی پیش از پایلوت (۲۲ آبان ۱۴۰۵).
//
// خانواده‌ها:
//  - مبدأ: سرور هرگز سرآیند CORS نمی‌فرستد؛ درخواست تغییردهنده از مبدأ دیگر ۴۰۳. منفی: همان مبدأ و بی‌مبدأ می‌گذرند.
//  - ورود: قفل شبکه+مرورگر (۸)، قفل فقط شبکه با چرخاندن User-Agent (۴۰)، قفل نام کاربری (۲۰)،
//    و مرورگر شناخته‌شده که از قفل نام کاربری رد می‌شود ولی با رمز غلط هنوز رد می‌شود.
//  - اجرای یک‌باره: همان کلید = همان پاسخ و یک ثبت؛ همان کلید با بدنهٔ دیگر ۴۲۲؛ کلید کاربر دیگر
//    پاسخ این کاربر را نمی‌دهد؛ ۴۰۹ «شاید تکراری» ذخیره نمی‌شود؛ کلید بدشکل ۴۰۰؛ بی‌کلید همان رفتار قبلی.
//  - شکل بدنه: `__proto__` و `constructor` در هر عمق و در querystring، عمق بیش از حد، JSON خراب — همه ۴۰۰ بی‌جزئیات فنی.
//  - جدایی دفتر: عضو دفتر الف با شناسهٔ دفتر ب ۴۰۳ می‌گیرد و رویدادش ثبت می‌شود.
//  - سقف کاربر: تغییردهنده‌های بیش از سقف ۴۲۹ با Retry-After؛ خواندن هنوز می‌گذرد.
//  - دفتر رویدادها: فقط مدیر سامانه؛ هر کاربر فقط ورودهای خودش، بی‌جزئیات دیگران.
//  - سقف AI، لاگ بی‌راز، صندوق خطا، هش رمز و عکس پیش از migration: آزمون واحد.
// دادهٔ آزمون ساختگی است.

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { tempDatabase, removeTempDatabase } from './helpers/tempPath.js';
import { FixedWindowLimiter, beginIdempotent, ensureIdempotencySchema, finishIdempotent, inspectBody, validIdempotencyKey } from '../server/requestGuards.js';
import { aiBudgetError, consumeAiCall, resetAiBudget, setAiActorResolver, AI_LIMITS } from '../server/aiBudget.js';
import { redact, redactText } from '../server/log.js';
import { ensureSecurityEventSchema, listServerErrors, recordSecurityEvent, recordServerError, resolveServerError, routeShape } from '../server/securityEvents.js';

const memory = () => new DatabaseSync(':memory:');

async function startServer(databasePath, env = {}) {
  const child = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, PORT: '0', NODE_ENV: 'test', DATABASE_PATH: databasePath, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`سرور بالا نیامد: ${output}`)), 30_000);
    child.stdout.on('data', (chunk) => {
      output += chunk;
      const match = output.match(/listening on port (\d+)/);
      if (match) { clearTimeout(timer); resolve(Number(match[1])); }
    });
    child.stderr.on('data', (chunk) => { output += chunk; });
    child.on('exit', (code) => { clearTimeout(timer); reject(new Error(`سرور با کد ${code} بیرون رفت: ${output}`)); });
  });
  return { child, base: `http://127.0.0.1:${port}`, output: () => output };
}

function client(base) {
  const login = async (username, password, { userAgent = 'security-test', device = '' } = {}) => {
    const response = await fetch(`${base}/api/auth/login`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': userAgent, ...(device ? { cookie: device } : {}) },
      body: JSON.stringify({ username, password }),
    });
    const body = await response.json().catch(() => ({}));
    const cookies = response.headers.getSetCookie().map((value) => value.split(';')[0]);
    return {
      status: response.status, body, retryAfter: response.headers.get('retry-after'),
      session: response.ok ? { cookie: cookies.filter((c) => !c.startsWith('hy_device=')).join('; '), csrf: body.csrfToken, workspace: body.workspace?.id } : null,
      device: cookies.find((c) => c.startsWith('hy_device=')) || '',
    };
  };
  const call = async (session, method, path, body, headers = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: { cookie: session.cookie, 'x-csrf-token': session.csrf, 'x-workspace-id': session.workspace, ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
      ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
    });
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { status: response.status, data, headers: response.headers };
  };
  return { login, call };
}

// ── آزمون‌های واحد ──────────────────────────────────────────────────────────────

test('شکل بدنه: کلیدهای آلوده‌کنندهٔ پروتوتایپ در هر عمق، عمق و اندازهٔ غیرعادی رد؛ بدنهٔ عادی می‌گذرد', () => {
  assert.equal(inspectBody({ transcript: 'خرید کاغذ', transactions: [{ amount: 1, tags: ['a'] }] }), null);
  assert.equal(inspectBody(JSON.parse('{"__proto__":{"isAdmin":true}}')), 'BODY_FORBIDDEN_KEY');
  assert.equal(inspectBody(JSON.parse('{"a":[{"b":{"constructor":{"prototype":{}}}}]}')), 'BODY_FORBIDDEN_KEY');
  assert.equal(inspectBody({ prototype: 1 }), 'BODY_FORBIDDEN_KEY');
  let deep = {}; const root = deep;
  for (let index = 0; index < 40; index += 1) { deep.next = {}; deep = deep.next; }
  assert.equal(inspectBody(root), 'BODY_TOO_DEEP');
  assert.equal(inspectBody(Array.from({ length: 60_000 }, () => 1)), 'BODY_TOO_COMPLEX');
  assert.equal(inspectBody({ ['x'.repeat(300)]: 1 }), 'BODY_KEY_TOO_LONG');
  assert.equal(inspectBody(undefined), null);
  assert.equal(inspectBody('متن ساده'), null);
});

test('سقف پنجرهٔ ثابت: تا سقف می‌گذرد، بعد Retry-After درست، و پنجرهٔ تازه دوباره باز', () => {
  const limiter = new FixedWindowLimiter({ limit: 3, windowMs: 60_000 });
  for (let index = 0; index < 3; index += 1) assert.equal(limiter.consume('u', 1_000).allowed, true);
  const blocked = limiter.consume('u', 31_000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSeconds, 30);
  assert.equal(limiter.consume('other', 31_000).allowed, true, 'کاربر دیگر جداست');
  assert.equal(limiter.consume('u', 61_001).allowed, true, 'پنجرهٔ تازه');
});

test('اجرای یک‌باره در پایگاه: پاسخ موفق تکرار می‌شود، ناموفق نه، و مرز کاربر و بدنه', () => {
  const database = memory();
  ensureIdempotencySchema(database);
  const scope = { userId: 'u1', workspaceId: 'w1', key: 'key-0000000001', method: 'POST', path: '/api/transactions', body: { a: 1 } };
  assert.equal(beginIdempotent(database, scope).action, 'proceed');
  assert.equal(beginIdempotent(database, scope).code, 'IDEMPOTENCY_IN_PROGRESS', 'هنوز در حال اجرا');
  finishIdempotent(database, scope, { status: 201, body: { ids: ['t1'] } });
  assert.deepEqual(beginIdempotent(database, scope), { action: 'replay', status: 201, body: { ids: ['t1'] } });
  assert.equal(beginIdempotent(database, { ...scope, body: { a: 2 } }).code, 'IDEMPOTENCY_KEY_REUSED');
  assert.equal(beginIdempotent(database, { ...scope, workspaceId: 'w2' }).code, 'IDEMPOTENCY_KEY_REUSED', 'همان کلید در دفتر دیگر');
  assert.equal(beginIdempotent(database, { ...scope, userId: 'u2' }).action, 'proceed', 'کلید کاربر دیگر پاسخ این کاربر نیست');
  // ۴۰۹ «شاید تکراری» یعنی چیزی ثبت نشده: نگه داشته نمی‌شود.
  const duplicate = { ...scope, key: 'key-0000000002' };
  beginIdempotent(database, duplicate);
  finishIdempotent(database, duplicate, { status: 409, body: { code: 'POSSIBLE_DUPLICATE' } });
  assert.equal(beginIdempotent(database, duplicate).action, 'proceed');
  // اجرای معلق کهنه (فرایند وسط کار بسته شد) دوباره اجرا می‌شود.
  const stale = { ...scope, key: 'key-0000000003' };
  beginIdempotent(database, stale, new Date('2026-11-13T08:00:00Z'));
  assert.equal(beginIdempotent(database, stale, new Date('2026-11-13T08:03:00Z')).action, 'proceed');
  assert.equal(validIdempotencyKey('short'), false);
  assert.equal(validIdempotencyKey('9b1c3d2e-0000-4000-8000-000000000000'), true);
  assert.equal(validIdempotencyKey('bad key with spaces'), false);
});

test('سقف AI: هر کاربر و هر دفتر؛ بی‌کاربر شمرده نمی‌شود؛ ردشده از سهمیه کم نمی‌کند', () => {
  resetAiBudget();
  setAiActorResolver(() => null);
  for (let index = 0; index < AI_LIMITS.userPerMinute + 5; index += 1) assert.equal(consumeAiCall('understanding', 1_000).counted, false);
  setAiActorResolver(() => ({ userId: 'ai-user', workspaceId: 'ai-ws' }));
  for (let index = 0; index < AI_LIMITS.userPerMinute; index += 1) consumeAiCall('understanding', 1_000);
  assert.throws(() => consumeAiCall('understanding', 2_000), (error) => error.code === 'AI_RATE_LIMIT' && error.status === 429 && error.retryAfterSeconds === 59);
  assert.throws(() => consumeAiCall('understanding', 3_000), (error) => error.code === 'AI_RATE_LIMIT');
  assert.equal(consumeAiCall('understanding', 61_001).counted, true, 'دقیقهٔ تازه');
  setAiActorResolver(() => ({ userId: 'ai-user-2', workspaceId: 'ai-ws' }));
  assert.equal(consumeAiCall('understanding', 61_002).counted, true, 'کاربر دیگر همان دفتر سهمیهٔ دقیقه‌ای خودش را دارد');
  assert.match(aiBudgetError(10, 'workspace').message, /روزانه/);
  resetAiBudget();
  setAiActorResolver(() => null);
});

test('لاگ بی‌راز: کلید حساس در هر عمق، کلید در نشانی، Bearer، sk- و AIza؛ رشتهٔ بلند بریده', () => {
  const output = redact({
    password: 'p', nested: { apiKey: 'k', list: [{ token: 't' }], cookie: 'c' }, Authorization: 'Bearer x',
    url: 'https://generativelanguage.googleapis.com/v1/models?key=AIzaSyA1234567890abcdefghijklmno&x=1',
    note: 'call with Bearer abc.def.ghi and sk-proj-ABCDEFGHIJ1234',
    long: 'ا'.repeat(2000),
  });
  assert.equal(output.password, '[redacted]');
  assert.equal(output.nested.apiKey, '[redacted]');
  assert.equal(output.nested.list[0].token, '[redacted]');
  assert.equal(output.nested.cookie, '[redacted]');
  assert.equal(output.Authorization, '[redacted]');
  assert.doesNotMatch(output.url, /AIzaSy/);
  assert.match(output.url, /key=\[redacted\]/);
  assert.doesNotMatch(output.note, /abc\.def|ABCDEFGHIJ/);
  assert.ok(output.long.length < 700);
  const error = Object.assign(new Error('fail sk-secretsecretsecret'), { code: 'X', details: { password: 'y' } });
  const logged = redact({ error });
  assert.doesNotMatch(JSON.stringify(logged), /secretsecret|"y"/);
  assert.equal(redactText('no secrets'), 'no secrets');
});

test('صندوق خطای سرور: گروه با شکل نشانی، شمارش، بی‌راز، و بستن', () => {
  const database = memory();
  ensureSecurityEventSchema(database);
  assert.equal(routeShape('/api/transactions/9b1c3d2e-0000-4000-8000-000000000000/correct'), '/api/transactions/:id/correct');
  assert.equal(routeShape('/api/invoices/42?x=1'), '/api/invoices/:id');
  const error = new Error('no such column: foo; key=AIzaSyA1234567890abcdefghijklmno');
  const first = recordServerError(database, { error, method: 'POST', path: '/api/transactions/9b1c3d2e-0000-4000-8000-000000000000/correct', requestId: 'r1' });
  const second = recordServerError(database, { error, method: 'POST', path: '/api/transactions/11111111-0000-4000-8000-000000000000/correct', requestId: 'r2' });
  assert.equal(first, second, 'شناسهٔ متفاوت، همان خطا');
  const [item] = listServerErrors(database);
  assert.equal(item.count, 2);
  assert.equal(item.lastRequestId, 'r2');
  assert.doesNotMatch(item.message, /AIzaSy/);
  assert.equal(resolveServerError(database, first), true);
  assert.equal(listServerErrors(database).length, 0);
  assert.equal(listServerErrors(database, { includeResolved: true }).length, 1);
  assert.throws(() => recordSecurityEvent(database, { type: 'not-a-type' }), /Unknown security event type/);
});

test('کوکی دستگاه: فقط برای همان کاربر، دست‌کاری‌شده یا بدشکل نامعتبر', async () => {
  const { deviceTokenFor, deviceTokenIsValid } = await import('../server/security.js');
  const token = deviceTokenFor('user-a');
  assert.equal(deviceTokenIsValid(token, 'user-a'), true);
  assert.equal(deviceTokenIsValid(token, 'user-b'), false, 'کوکی کاربر دیگر');
  assert.equal(deviceTokenIsValid(`${token.split('.')[0]}.AAAA`, 'user-a'), false);
  assert.equal(deviceTokenIsValid(`x${token}`, 'user-a'), false);
  assert.equal(deviceTokenIsValid('', 'user-a'), false);
  assert.equal(deviceTokenIsValid(token, null), false);
});

test('صف آفلاین: «صبر کن» سرور (۴۲۹ و اجرای هم‌زمان) تلاش شمرده نمی‌شود؛ خطای ورودی هنوز دائمی است', async () => {
  const { isNetworkQueueError, isPermanentQueueError } = await import('../src/lib/offlineScope.js');
  for (const error of [{ status: 429, code: 'RATE_LIMIT' }, { status: 429, code: 'AI_RATE_LIMIT' }, { status: 409, code: 'IDEMPOTENCY_IN_PROGRESS' }]) {
    assert.equal(isNetworkQueueError(error), true, error.code);
    assert.equal(isPermanentQueueError(error) && error.status !== 409, false, error.code);
  }
  assert.equal(isNetworkQueueError({ status: 409, code: 'POSSIBLE_DUPLICATE' }), false);
  assert.equal(isNetworkQueueError({ status: 400, code: 'INVALID_INPUT' }), false);
  assert.equal(isPermanentQueueError({ status: 400 }), true);
});

// ── از راه HTTP ────────────────────────────────────────────────────────────────

test('از راه HTTP: مبدأ، ورود، اجرای یک‌باره، شکل بدنه، جدایی دفتر، سقف کاربر و دفتر رویدادها', async () => {
  const databasePath = tempDatabase('security-hardening');
  const admin = 'security-admin';
  const adminPassword = `a1${randomBytes(18).toString('base64url')}`;
  const server = await startServer(databasePath, {
    ADMIN_USERNAME: admin, ADMIN_PASSWORD: adminPassword,
    RATE_LIMIT_ANONYMOUS_PER_MINUTE: '1000', RATE_LIMIT_USER_MUTATIONS_PER_MINUTE: '60',
  });
  const { login, call } = client(server.base);
  try {
    // ── مبدأ و CORS
    const health = await fetch(`${server.base}/api/health`, { headers: { origin: 'https://evil.example' } });
    assert.equal(health.headers.get('access-control-allow-origin'), null, 'هیچ سرآیند CORS');
    const preflight = await fetch(`${server.base}/api/transactions`, { method: 'OPTIONS', headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' } });
    assert.equal(preflight.headers.get('access-control-allow-origin'), null);
    assert.equal(preflight.headers.get('access-control-allow-credentials'), null);

    const owner = await login(admin, adminPassword);
    assert.equal(owner.status, 200);
    assert.ok(owner.device, 'کوکی دستگاه شناخته‌شده');
    const session = owner.session;
    const foreign = await call(session, 'POST', '/api/transactions', { transactions: [] }, { origin: 'https://evil.example' });
    assert.equal(foreign.status, 403);
    assert.equal(foreign.data.code, 'INVALID_ORIGIN');
    const sameOrigin = await call(session, 'POST', '/api/transactions', { transactions: [] }, { origin: server.base });
    assert.equal(sameOrigin.status, 400, 'همان مبدأ از دروازه رد می‌شود و به اعتبارسنجی مسیر می‌رسد');
    const noCsrf = await call({ ...session, csrf: 'wrong' }, 'POST', '/api/transactions', { transactions: [] });
    assert.equal(noCsrf.data.code, 'CSRF_INVALID');

    // ── شکل بدنه و خطای بی‌جزئیات
    const polluted = await call(session, 'POST', '/api/transactions', '{"transactions":[{"amount":1,"__proto__":{"admin":true}}]}');
    assert.equal(polluted.status, 400);
    assert.equal(polluted.data.code, 'BODY_FORBIDDEN_KEY');
    const pollutedQuery = await call(session, 'GET', '/api/transactions?__proto__=1');
    assert.equal(pollutedQuery.data.code, 'BODY_FORBIDDEN_KEY');
    const broken = await call(session, 'POST', '/api/transactions', '{"transactions": [');
    assert.equal(broken.status, 400);
    assert.equal(broken.data.code, 'BODY_INVALID_JSON');
    assert.doesNotMatch(JSON.stringify(broken.data), /Unexpected|at JSON|stack|node_modules/i, 'پیام کتابخانه بیرون نمی‌رود');
    assert.ok(broken.data.requestId, 'شناسهٔ درخواست برای پیگیری');

    // ── اجرای یک‌باره
    const payload = { transcript: 'فروش نقدی ۳۵۰ هزار', transactions: [{ amount: 350_000, type: 'income', category: 'فروش', occurredAt: '2026-11-10T08:00:00.000Z' }] };
    const key = 'offline-item-0001-aaaa';
    const first = await call(session, 'POST', '/api/transactions', payload, { 'idempotency-key': key });
    assert.equal(first.status, 201, JSON.stringify(first.data));
    // پاسخ اول «گم شد»؛ صف آفلاین همان قلم را با همان کلید دوباره می‌فرستد.
    const again = await call(session, 'POST', '/api/transactions', payload, { 'idempotency-key': key });
    assert.equal(again.status, 201);
    assert.equal(again.headers.get('idempotent-replayed'), 'true');
    assert.deepEqual(again.data.ids, first.data.ids);
    const listed = await call(session, 'GET', '/api/transactions?query=' + encodeURIComponent('فروش نقدی'));
    assert.equal(listed.data.items.filter((item) => item.amount === 350_000).length, 1, 'فقط یک ثبت');
    const reused = await call(session, 'POST', '/api/transactions', { ...payload, transcript: 'چیز دیگر' }, { 'idempotency-key': key });
    assert.equal(reused.status, 422);
    assert.equal(reused.data.code, 'IDEMPOTENCY_KEY_REUSED');
    // بی‌کلید همان رفتار قبلی: ثبت هم‌متن چند دقیقه بعد «شاید تکراری» است.
    const unkeyed = await call(session, 'POST', '/api/transactions', payload);
    assert.equal(unkeyed.status, 409);
    assert.equal(unkeyed.data.code, 'POSSIBLE_DUPLICATE');
    // ۴۰۹ نگه داشته نمی‌شود: «تکراری نیست» با همان کلید اجرا می‌شود.
    const dupKey = 'dup-confirm-0001-bbbb';
    assert.equal((await call(session, 'POST', '/api/transactions', payload, { 'idempotency-key': dupKey })).status, 409);
    const confirmed = await call(session, 'POST', '/api/transactions', payload, { 'idempotency-key': dupKey, 'x-allow-duplicate': '1' });
    assert.equal(confirmed.status, 201);
    const badKey = await call(session, 'POST', '/api/transactions', payload, { 'idempotency-key': 'x' });
    assert.equal(badKey.data.code, 'IDEMPOTENCY_KEY_INVALID');

    // ── عضو دوم و دفتر دوم
    const memberPassword = `Temp-${randomBytes(9).toString('base64url')}-9921`;
    const added = await call(session, 'POST', '/api/workspace/members', { username: 'security-member', displayName: 'عضو آزمون', role: 'accountant', temporaryPassword: memberPassword });
    assert.equal(added.status, 201, JSON.stringify(added.data));
    const secondWorkspace = await call(session, 'POST', '/api/workspaces', { name: 'دفتر دوم آزمون', profileType: 'business' });
    assert.equal(secondWorkspace.status, 201, JSON.stringify(secondWorkspace.data));
    let member = (await login('security-member', memberPassword)).session;
    const newMemberPassword = `Member-${randomBytes(9).toString('base64url')}-4417`;
    assert.equal((await call(member, 'POST', '/api/auth/password', { currentPassword: memberPassword, newPassword: newMemberPassword })).status, 204);
    member = (await login('security-member', newMemberPassword)).session;
    // کلید مالک برای عضو معنایی ندارد: اجرای تازه است، نه پاسخ مالک.
    const memberSameKey = await call(member, 'POST', '/api/transactions', { ...payload, transcript: 'ثبت عضو' }, { 'idempotency-key': key });
    assert.notEqual(memberSameKey.headers.get('idempotent-replayed'), 'true');
    const crossWorkspace = await call({ ...member, workspace: secondWorkspace.data.workspace.id }, 'GET', '/api/transactions');
    assert.equal(crossWorkspace.status, 403);
    assert.equal(crossWorkspace.data.code, 'WORKSPACE_FORBIDDEN');
    const forbiddenRole = await call(member, 'GET', '/api/workspace/members');
    assert.equal(forbiddenRole.status, 403);

    // ── دفتر رویدادها: فقط مدیر سامانه
    assert.equal((await call(member, 'GET', '/api/security/events')).status, 403);
    assert.equal((await call(member, 'GET', '/api/security/server-errors')).status, 403);
    const mine = await call(member, 'GET', '/api/security/my-events');
    assert.equal(mine.status, 200);
    assert.ok(mine.data.items.every((item) => ['login-success', 'login-failure', 'login-blocked', 'logout', 'password-changed', 'password-change-failed', 'session-revoked', 'sessions-revoked-others'].includes(item.type)));
    assert.ok(mine.data.items.every((item) => item.detail === undefined && item.userId === undefined), 'بی‌جزئیات');
    const events = await call(session, 'GET', '/api/security/events?limit=200');
    assert.equal(events.status, 200);
    const types = new Set(events.data.items.map((item) => item.type));
    for (const type of ['login-success', 'origin-rejected', 'csrf-rejected', 'input-rejected', 'member-added', 'workspace-created', 'password-changed', 'workspace-forbidden', 'role-forbidden']) {
      assert.ok(types.has(type), `رویداد ${type}`);
    }
    const crossEvent = events.data.items.find((item) => item.type === 'workspace-forbidden');
    assert.equal(crossEvent.detail.requested, secondWorkspace.data.workspace.id);
    assert.doesNotMatch(JSON.stringify(events.data), new RegExp(`${adminPassword}|${newMemberPassword}|${memberPassword}`), 'هیچ رمزی در دفتر رویدادها');

    // بایگانی دفتر دوم: رویداد شناسهٔ دفتر هدف را دارد، نه بخش دیگری از نشانی.
    const archived = await call(session, 'POST', `/api/workspaces/${secondWorkspace.data.workspace.id}/archive`, {});
    assert.equal(archived.status, 200, JSON.stringify(archived.data));
    const archiveEvent = (await call(session, 'GET', '/api/security/events?type=workspace-archived')).data.items[0];
    assert.equal(archiveEvent.detail.targetWorkspaceId, secondWorkspace.data.workspace.id);
    const memberEvent = (await call(session, 'GET', '/api/security/events?type=member-added')).data.items[0];
    assert.equal(memberEvent.detail.username, 'security-member');
    assert.equal(memberEvent.detail.role, 'accountant');
    assert.equal(memberEvent.detail.temporaryPassword, undefined);

    // ── قفل‌های ورود
    // نام کاربری: مهاجمی که نام مالک را می‌داند ۲۰ بار رمز غلط می‌زند، هر بار با User-Agent
    // تازه تا قفل شبکه+مرورگر (۸) نرسد.
    for (let index = 0; index < 20; index += 1) {
      const failed = await login(admin, 'wrong-password-1234', { userAgent: `attacker-ua-${index}` });
      assert.equal(failed.status, 401, `تلاش ${index}`);
    }
    const lockedOut = await login(admin, adminPassword, { userAgent: 'owner-new-browser' });
    assert.equal(lockedOut.status, 429, 'قفل نام کاربری حتی با رمز درست، از مرورگر ناشناخته');
    assert.ok(Number(lockedOut.retryAfter) > 0);
    // مرورگری که پیش‌تر درست وارد شده از قفل نام کاربری رد می‌شود…
    const known = await login(admin, adminPassword, { userAgent: 'owner-known-browser', device: owner.device });
    assert.equal(known.status, 200, 'مالک از مرورگر شناخته‌شده‌اش وارد می‌شود');
    // …ولی کوکی دستگاه جای رمز نیست.
    assert.equal((await login(admin, 'wrong-password-1234', { userAgent: 'owner-known-browser-2', device: owner.device })).status, 401);
    // فقط شبکه: چرخاندن User-Agent پس از ۴۰ خطا از همین IP دیگر کمکی نمی‌کند.
    let networkBlocked = false;
    for (let index = 0; index < 45 && !networkBlocked; index += 1) {
      const attempt = await login(`nobody-${index}`, 'wrong-password-1234', { userAgent: `rotating-${index}` });
      networkBlocked = attempt.status === 429;
    }
    assert.equal(networkBlocked, true, 'قفل فقط شبکه');

    // ── سقف تغییردهنده‌های هر کاربر (۶۰ در دقیقه در این سرور)؛ خواندن هنوز می‌گذرد
    const fresh = known.session;
    let limited = null;
    for (let index = 0; index < 70 && !limited; index += 1) {
      const result = await call(fresh, 'POST', '/api/transactions', { transactions: [] });
      if (result.status === 429) limited = result;
    }
    assert.ok(limited, 'سقف تغییردهنده');
    assert.equal(limited.data.code, 'RATE_LIMIT');
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
    assert.equal((await call(fresh, 'GET', '/api/security/server-errors')).status, 200, 'خواندن جدا شمرده می‌شود');
    const after = await call(fresh, 'GET', '/api/security/events?type=rate-limited');
    assert.ok(after.data.items.length >= 1);
    assert.equal((await call(fresh, 'GET', '/api/security/events?type=login-blocked')).data.items.length > 0, true);
  } finally {
    server.child.kill();
    removeTempDatabase(databasePath);
  }
});

test('از راه HTTP: سقف بی‌نشست برای هر شبکه', async () => {
  const databasePath = tempDatabase('security-anon');
  const server = await startServer(databasePath, {
    ADMIN_USERNAME: 'anon-admin', ADMIN_PASSWORD: `a1${randomBytes(18).toString('base64url')}`, RATE_LIMIT_ANONYMOUS_PER_MINUTE: '15',
  });
  try {
    let limited = null;
    for (let index = 0; index < 20 && !limited; index += 1) {
      const response = await fetch(`${server.base}/api/transactions`);
      if (response.status === 429) limited = response;
      else assert.equal(response.status, 401);
    }
    assert.ok(limited, 'درخواست بی‌نشست سقف دارد');
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
    assert.equal((await fetch(`${server.base}/api/health`)).status, 200, 'health هرگز سقف نمی‌خورد');
  } finally {
    server.child.kill();
    removeTempDatabase(databasePath);
  }
});
