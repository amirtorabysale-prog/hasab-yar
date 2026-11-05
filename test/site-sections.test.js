// بخش‌های سایت که مدیر سامانه موقتاً خاموش می‌کند.
//
// خانواده:
//  - خاموش‌کردن: از فهرست صفحه‌های کاربر بیرون؛ روشن‌کردن دوباره: برمی‌گردد.
//  - مدیر سامانه: همیشه همه را می‌بیند.
//  - قفل: «امروز» و «تنظیمات» خاموش‌شدنی نیستند، حتی اگر ردیفی دستی در جدول باشد.
//  - ورودی بد: شناسهٔ ناشناخته، صفحهٔ پنهان کد (مالیات)، وضعیت غیربولی.
//  - دسترسی: فقط مدیر سامانه، نه مالک یا مدیر دفتر.

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { tempDatabase, removeTempDatabase } from './helpers/tempPath.js';
import { applySiteSections, disabledSections, listSiteSections, setSiteSection } from '../server/siteSections.js';
import { screensFor } from '../shared/experience.js';
import { minimumRoleForRequest } from '../server/access.js';

const ids = (screens) => screens.map((screen) => screen.id);
const owner = () => screensFor({ role: 'owner', experience: 'professional', profileType: 'business' });

test('خاموش‌کردن بخش را از فهرست کاربر برمی‌دارد و روشن‌کردن برمی‌گرداند', () => {
  const database = new DatabaseSync(':memory:');
  assert.equal(listSiteSections(database).every((item) => item.enabled), true);
  setSiteSection(database, 'pilot', false, { updatedBy: 'admin' });
  setSiteSection(database, 'dna', false);
  const hidden = applySiteSections(owner(), disabledSections(database));
  assert.ok(!ids(hidden).includes('pilot'));
  assert.ok(!ids(hidden).includes('dna'));
  assert.ok(ids(hidden).includes('accounting'), 'بخش‌های دیگر دست نمی‌خورند');
  assert.ok(ids(applySiteSections(owner(), disabledSections(database), { isSystemAdmin: true })).includes('pilot'), 'مدیر سامانه همه را می‌بیند');
  setSiteSection(database, 'pilot', true);
  assert.ok(ids(applySiteSections(owner(), disabledSections(database))).includes('pilot'));
  const pilot = listSiteSections(database).find((item) => item.id === 'pilot');
  assert.equal(pilot.enabled, true);
  assert.match(pilot.audience, /فقط محیط حرفه‌ای · حسابدار به بالا · فقط دفتر کسب‌وکار/);
});

test('امروز و تنظیمات قفل‌اند؛ شناسهٔ ناشناخته، صفحهٔ پنهان و وضعیت نامعتبر رد می‌شوند', () => {
  const database = new DatabaseSync(':memory:');
  assert.throws(() => setSiteSection(database, 'today', false), { code: 'SECTION_LOCKED' });
  assert.throws(() => setSiteSection(database, 'settings', false), { code: 'SECTION_LOCKED' });
  assert.throws(() => setSiteSection(database, 'nope', false), { status: 404 });
  assert.throws(() => setSiteSection(database, 'tax', true), { status: 404 }, 'پنهان‌بودن مالیات تصمیم کد است، نه این صفحه');
  assert.throws(() => setSiteSection(database, 'pilot', 'false'), { code: 'INVALID_INPUT' });
  // حتی ردیف دستی در جدول، امروز را از کاربر نمی‌گیرد.
  database.prepare("INSERT INTO site_sections (screen_id,enabled) VALUES ('today',0)").run();
  assert.ok(ids(applySiteSections(owner(), disabledSections(database))).includes('today'));
  assert.ok(!listSiteSections(database).some((item) => item.id === 'tax'));
});

test('دسترسی مسیر: نقش دفتر مانع نیست؛ مرز در خود مسیر است', () => {
  assert.equal(minimumRoleForRequest('PUT', '/site-sections/pilot'), 'viewer');
  assert.equal(minimumRoleForRequest('GET', '/site-sections'), 'viewer');
});

test('از راه HTTP: کاربر دیگر بخش خاموش را نمی‌بیند، مدیر سامانه می‌بیند؛ فقط مدیر سامانه تغییر می‌دهد', async () => {
  const databasePath = tempDatabase('site-sections');
  const username = 'sections-admin';
  const password = `a1${randomBytes(24).toString('base64url')}`;
  const child = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, PORT: '0', NODE_ENV: 'test', DATABASE_PATH: databasePath, ADMIN_USERNAME: username, ADMIN_PASSWORD: password },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    const port = await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error(`سرور بالا نیامد: ${output}`)), 30_000);
      child.stdout.on('data', (chunk) => {
        output += chunk;
        const match = output.match(/listening on port (\d+)/);
        if (match) { clearTimeout(timer); resolve(Number(match[1])); }
      });
      child.stderr.on('data', (chunk) => { output += chunk; });
    });
    const base = `http://127.0.0.1:${port}`;
    const signIn = async (name, secret) => {
      const response = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: name, password: secret }) });
      assert.equal(response.status, 200, `ورود ${name}`);
      const body = await response.json();
      return { cookie: response.headers.getSetCookie().map((value) => value.split(';')[0]).join('; '), csrf: body.csrfToken, workspace: body.workspace?.id };
    };
    const call = async (session, method, path, body) => {
      const response = await fetch(base + path, {
        method, headers: { cookie: session.cookie, 'x-csrf-token': session.csrf, 'x-workspace-id': session.workspace, 'content-type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: response.status, data: await response.json().catch(() => ({})) };
    };
    const screensOf = async (session) => (await call(session, 'GET', '/api/bootstrap')).data.access.screens.map((screen) => screen.id);

    const admin = await signIn(username, password);
    const temporary = `a1${randomBytes(18).toString('base64url')}`;
    assert.equal((await call(admin, 'POST', '/api/workspace/members', { username: 'sections-member', role: 'manager', temporaryPassword: temporary })).status, 201);
    let member = await signIn('sections-member', temporary);
    const changed = `a1${randomBytes(18).toString('base64url')}`;
    await call(member, 'POST', '/api/auth/password', { currentPassword: temporary, newPassword: changed });
    member = await signIn('sections-member', changed);

    assert.ok((await screensOf(member)).includes('report'));
    const off = await call(admin, 'PUT', '/api/site-sections/report', { enabled: false });
    assert.equal(off.status, 200);
    assert.equal(off.data.item.enabled, false);
    assert.ok(!(await screensOf(member)).includes('report'), 'کاربر دیگر بخش خاموش را نمی‌بیند');
    assert.ok((await screensOf(admin)).includes('report'), 'مدیر سامانه همچنان می‌بیند');
    assert.ok((await screensOf(member)).includes('today'));

    assert.equal((await call(member, 'GET', '/api/site-sections')).status, 403, 'مدیر دفتر مدیر سامانه نیست');
    assert.equal((await call(member, 'PUT', '/api/site-sections/report', { enabled: true })).status, 403);
    assert.equal((await call(admin, 'PUT', '/api/site-sections/today', { enabled: false })).status, 400);

    assert.equal((await call(admin, 'PUT', '/api/site-sections/report', { enabled: true })).status, 200);
    assert.ok((await screensOf(member)).includes('report'));
  } finally {
    child.kill();
    removeTempDatabase(databasePath);
  }
});
