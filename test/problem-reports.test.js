// گزارش مشکل: از هر صفحه، با متن، صدا یا تصویر؛ صندوق یک‌جای مدیر سامانه.
//
// خانواده:
//  - شکل گزارش: فقط متن، فقط صدا، متن با صدا، متن با تصویر؛ منفی: خالی، دو حرف بی‌صدا، متن بیش از سقف.
//  - پیوست: webm (Chrome)، mp4 (Safari)، ogg، wav؛ PNG، JPEG، WebP. منفی: SVG، HTML با
//    نام .png، صدای ساختگی، فایل بیش از سقف — نوع از بایت‌ها خوانده می‌شود، نه از ادعای مرورگر.
//  - زمینهٔ فنی: کلیدهای ناشناخته دور ریخته می‌شوند، خطاها حداکثر ده تا، JSON خراب بی‌اثر.
//  - دسترسی: هر نقش دفتر (حتی «فقط مشاهده») و هر دو تجربه می‌فرستند؛ صندوق و تغییر
//    وضعیت فقط مدیر سامانه؛ پیوستِ گزارش دیگری «پیدا نشد».
//  - سقف: بیست گزارش در ساعت برای هر کاربر.
// دادهٔ آزمون ساختگی است.

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { tempDatabase, removeTempDatabase } from './helpers/tempPath.js';
import {
  REPORT_LIMITS, cleanContext, createReport, listAllReports, listOwnReports, reportAttachment, sniffAudio, sniffImage, updateReport, validateReport,
} from '../server/problemReports.js';
import { minimumRoleForRequest } from '../server/access.js';
import { pathNeedsProfessional } from '../shared/experience.js';
import { recentClientErrors, recordClientError } from '../src/lib/diagnostics.js';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(24)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(24)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(16)]);
const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(60)]);
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from('ftypM4A '), Buffer.alloc(40)]);
const OGG = Buffer.concat([Buffer.from('OggS'), Buffer.alloc(40)]);
const WAV = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVEfmt '), Buffer.alloc(40)]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>');
const HTML = Buffer.from('<!doctype html><script>alert(1)</script>');

const memory = () => new DatabaseSync(':memory:');
let sequence = 0;
const add = (database, values, meta = {}) => createReport(database, values, { id: `r${(sequence += 1)}`, userId: 'u1', ...meta });

test('نوع پیوست از بایت‌ها: همهٔ قالب‌های مرورگرها پذیرفته، SVG و HTML و صدای ساختگی نه', () => {
  assert.equal(sniffAudio(WEBM), 'audio/webm');
  assert.equal(sniffAudio(MP4), 'audio/mp4');
  assert.equal(sniffAudio(OGG), 'audio/ogg');
  assert.equal(sniffAudio(WAV), 'audio/wav');
  assert.equal(sniffAudio(HTML), null);
  assert.equal(sniffAudio(PNG), null);
  assert.equal(sniffImage(PNG), 'image/png');
  assert.equal(sniffImage(JPEG), 'image/jpeg');
  assert.equal(sniffImage(WEBP), 'image/webp');
  assert.equal(sniffImage(SVG), null);
  assert.equal(sniffImage(HTML), null);
  assert.equal(sniffImage(WAV), null, 'RIFF صوتی تصویر WebP شمرده نمی‌شود');
  assert.equal(sniffImage(Buffer.alloc(3)), null);
});

test('شکل گزارش: متن، صدا، یا هر دو؛ خالی و بیش از سقف رد می‌شود', () => {
  assert.equal(validateReport({ description: 'فاکتور ذخیره نشد' }).description, 'فاکتور ذخیره نشد');
  assert.equal(validateReport({ audio: WEBM, audioSeconds: 12.34 }).audioSeconds, 12.3);
  assert.equal(validateReport({ description: 'این', audio: WEBM }).audioType, 'audio/webm', 'با صدا متن کوتاه اشکالی ندارد');
  assert.equal(validateReport({ description: 'صفحه سفید شد', image: PNG }).imageType, 'image/png');
  assert.throws(() => validateReport({ description: '' }), { code: 'PROBLEM_REPORT_EMPTY' });
  assert.throws(() => validateReport({ description: ' خط ' }), { code: 'PROBLEM_REPORT_EMPTY' });
  assert.throws(() => validateReport({ description: 'تصویر تنها', image: SVG }), /PNG، JPEG یا WebP/);
  assert.throws(() => validateReport({ description: 'صدای جعلی', audio: HTML }), /صدا قابل خواندن نیست/);
  assert.throws(() => validateReport({ description: 'x'.repeat(REPORT_LIMITS.descriptionMax + 1) }), /حداکثر/);
  assert.throws(() => validateReport({ description: 'بزرگ', audio: Buffer.concat([WEBM, Buffer.alloc(REPORT_LIMITS.audioBytesMax)]) }), { status: 413 });
  assert.equal(validateReport({ audio: WEBM, audioSeconds: 99_999 }).audioSeconds, REPORT_LIMITS.audioSecondsMax);
});

test('حافظهٔ خطای رابط: ده خطای آخر، مسیر بی‌پرس‌وجو', () => {
  for (let index = 0; index < 12; index += 1) recordClientError({ kind: 'api', method: 'GET', path: `/api/contacts?q=نام-${index}`, status: 500, message: `خطا ${index}` });
  const errors = recentClientErrors();
  assert.equal(errors.length, 10);
  assert.equal(errors[0].message, 'خطا 2');
  assert.ok(errors.every((item) => item.path === '/api/contacts'), 'جست‌وجوی کاربر در پرس‌وجو نمی‌ماند');
});

test('زمینهٔ فنی سرور: فقط کلیدهای شناخته، ده خطای آخر، JSON خراب یا بزرگ بی‌اثر', () => {
  const errors = Array.from({ length: 14 }, (_, index) => ({ kind: 'api', path: `/api/x/${index}`, status: 500, message: `m${index}`, secret: 'نه' }));
  const context = cleanContext(JSON.stringify({ path: '/ledger', viewport: '390×844', online: false, injected: 'x'.repeat(50), errors }));
  assert.equal(context.path, '/ledger');
  assert.equal(cleanContext({ where: 'دفتر مالی › فاکتورها' }).where, 'دفتر مالی › فاکتورها', 'نام صفحه برای صندوق مدیر می‌ماند');
  assert.equal(context.online, false);
  assert.equal(context.injected, undefined);
  assert.equal(context.errors.length, 10);
  assert.equal(context.errors[0].path, '/api/x/4');
  assert.equal(context.errors[0].secret, undefined);
  assert.deepEqual(cleanContext('{not json').errors, []);
  assert.deepEqual(cleanContext('x'.repeat(REPORT_LIMITS.contextBytesMax + 1)).errors, []);
});

test('ذخیره، گزارش‌های خودم، صندوق مدیر، وضعیت و پاسخ', () => {
  const database = memory();
  const mine = add(database, { description: 'دکمهٔ ثبت کار نکرد', screen: 'ledger', section: 'invoices', audio: WEBM, image: PNG, context: { path: '/ledger' } }, { workspaceId: 'w1', releaseSha: 'abc1234' });
  add(database, { description: 'گزارش کاربر دیگر' }, { userId: 'u2' });
  assert.equal(mine.hasAudio, true);
  assert.equal(mine.hasImage, true);
  assert.equal(mine.status, 'new');
  assert.equal(mine.context.path, '/ledger');
  assert.equal(listOwnReports(database, 'u1').length, 1);
  assert.equal(listOwnReports(database, 'u2').length, 1);
  assert.equal(listAllReports(database).items.length, 2);
  const updated = updateReport(database, mine.id, { status: 'resolved', adminNote: 'در نسخهٔ تازه رفع شد' }, { updatedBy: 'admin' });
  assert.equal(updated.statusLabel, 'رفع شد');
  assert.equal(listOwnReports(database, 'u1')[0].adminNote, 'در نسخهٔ تازه رفع شد');
  assert.equal(listAllReports(database, { status: 'open' }).items.length, 1, 'رفع‌شده در «باز» نیست');
  assert.equal(listAllReports(database, { status: 'all' }).counts.resolved, 1);
  assert.throws(() => updateReport(database, mine.id, { status: 'deleted' }), /وضعیت/);
  assert.equal(updateReport(database, 'missing', { status: 'seen' }), null);
});

test('پیوست: صاحب گزارش و مدیر سامانه؛ دیگری «پیدا نشد»', () => {
  const database = memory();
  const report = add(database, { description: 'تصویر خطا', image: JPEG, audio: OGG });
  assert.equal(reportAttachment(database, report.id, 'image', { userId: 'u1' }).type, 'image/jpeg');
  assert.equal(reportAttachment(database, report.id, 'audio', { userId: 'admin', isAdmin: true }).type, 'audio/ogg');
  assert.equal(reportAttachment(database, report.id, 'image', { userId: 'u2' }), null);
  assert.equal(reportAttachment(database, report.id, 'audio_type', { userId: 'u1' }), null, 'نام ستون از ورودی ساخته نمی‌شود');
  const textOnly = add(database, { description: 'فقط متن است' });
  assert.equal(reportAttachment(database, textOnly.id, 'audio', { userId: 'u1' }), null);
});

test('سقف بیست گزارش در ساعت برای هر کاربر؛ کاربر دیگر و ساعت بعد آزاد', () => {
  const database = memory();
  const now = new Date('2026-11-03T10:00:00Z');
  for (let index = 0; index < REPORT_LIMITS.perUserPerHour; index += 1) add(database, { description: `گزارش ${index}` }, { now });
  assert.throws(() => add(database, { description: 'یکی دیگر' }, { now }), { status: 429 });
  assert.ok(add(database, { description: 'کاربر دیگر' }, { userId: 'u2', now }));
  assert.ok(add(database, { description: 'ساعت بعد' }, { now: new Date('2026-11-03T11:01:00Z') }));
});

test('دسترسی: هر نقش و هر دو تجربه گزارش می‌فرستند', () => {
  for (const [method, path] of [['POST', '/problem-reports'], ['GET', '/problem-reports/mine'], ['GET', '/problem-reports/r1/audio'], ['PATCH', '/problem-reports/r1']]) {
    assert.equal(minimumRoleForRequest(method, path), 'viewer', `${method} ${path}`);
    assert.equal(pathNeedsProfessional(path), false, `${path} در محیط ساده هم باز است`);
  }
});

test('از راه HTTP: فرستادن با صدا و تصویر، صندوق مدیر، و مرز کاربر دیگر', async () => {
  const databasePath = tempDatabase('problem-reports');
  const username = 'reports-admin';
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
      const headers = { cookie: session.cookie, 'x-csrf-token': session.csrf, 'x-workspace-id': session.workspace };
      if (body && !(body instanceof FormData)) headers['content-type'] = 'application/json';
      const response = await fetch(base + path, { method, headers, ...(body ? { body: body instanceof FormData ? body : JSON.stringify(body) } : {}) });
      const type = response.headers.get('content-type') || '';
      return { status: response.status, type, data: type.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer()) };
    };
    const form = (fields, files = {}) => {
      const value = new FormData();
      for (const [key, field] of Object.entries(fields)) value.append(key, field);
      // نوع ادعایی مرورگر عمداً غلط است؛ سرور از بایت‌ها می‌خواند.
      for (const [key, buffer] of Object.entries(files)) value.append(key, new Blob([buffer], { type: 'application/octet-stream' }), 'whatever.bin');
      return value;
    };

    const admin = await signIn(username, password);
    const sent = await call(admin, 'POST', '/api/problem-reports', form({
      description: 'گزارش آزمایشی: دکمهٔ ذخیره کار نکرد', screen: 'ledger', section: 'invoices', audioSeconds: '4.2',
      context: JSON.stringify({ path: '/ledger/invoices', errors: [{ kind: 'api', path: '/api/invoices', status: 500, message: 'خطای داخلی' }] }),
    }, { audio: WEBM, image: PNG }));
    assert.equal(sent.status, 201, JSON.stringify(sent.data));
    assert.equal(sent.data.item.hasAudio, true);
    assert.equal(sent.data.item.updatedBy, undefined, 'گزارش‌دهنده شناسهٔ تغییردهنده را نمی‌بیند');
    const id = sent.data.item.id;

    const svg = await call(admin, 'POST', '/api/problem-reports', form({ description: 'تصویر SVG' }, { image: SVG }));
    assert.equal(svg.status, 400);
    const empty = await call(admin, 'POST', '/api/problem-reports', form({ description: '' }));
    assert.equal(empty.status, 400);
    assert.equal(empty.data.code, 'PROBLEM_REPORT_EMPTY');

    const inbox = await call(admin, 'GET', '/api/problem-reports');
    assert.equal(inbox.status, 200);
    assert.equal(inbox.data.items.length, 1);
    assert.equal(inbox.data.items[0].user.username, username);
    assert.equal(inbox.data.items[0].context.errors[0].status, 500);
    assert.equal((await call(admin, 'GET', '/api/problem-reports/unseen-count')).data.count, 1);

    const audio = await call(admin, 'GET', `/api/problem-reports/${id}/audio`);
    assert.equal(audio.status, 200);
    assert.equal(audio.type, 'audio/webm');
    assert.deepEqual(audio.data, WEBM);
    const image = await call(admin, 'GET', `/api/problem-reports/${id}/image`);
    assert.equal(image.type, 'image/png');

    // کاربر دوم با نقش «فقط مشاهده»: می‌فرستد، ولی صندوق و پیوست دیگری را نمی‌بیند.
    const viewerPassword = `a1${randomBytes(18).toString('base64url')}`;
    const member = await call(admin, 'POST', '/api/workspace/members', { username: 'report-viewer', displayName: 'بیننده', role: 'viewer', temporaryPassword: viewerPassword });
    assert.equal(member.status, 201, JSON.stringify(member.data));
    let viewer = await signIn('report-viewer', viewerPassword);
    const newPassword = `a1${randomBytes(18).toString('base64url')}`;
    const changed = await call(viewer, 'POST', '/api/auth/password', { currentPassword: viewerPassword, newPassword });
    assert.ok([200, 204].includes(changed.status), JSON.stringify(changed.data));
    viewer = await signIn('report-viewer', newPassword);
    const own = await call(viewer, 'POST', '/api/problem-reports', form({ description: 'من فقط مشاهده‌گرم و گزارش می‌دهم' }));
    assert.equal(own.status, 201, JSON.stringify(own.data));
    assert.equal((await call(viewer, 'GET', '/api/problem-reports/mine')).data.items.length, 1);
    assert.equal((await call(viewer, 'GET', '/api/problem-reports')).status, 403);
    assert.equal((await call(viewer, 'GET', '/api/problem-reports/unseen-count')).status, 403);
    assert.equal((await call(viewer, 'PATCH', `/api/problem-reports/${id}`, { status: 'resolved' })).status, 403);
    assert.equal((await call(viewer, 'GET', `/api/problem-reports/${id}/audio`)).status, 404);

    const resolved = await call(admin, 'PATCH', `/api/problem-reports/${own.data.item.id}`, { status: 'resolved', adminNote: 'رفع شد؛ ممنون' });
    assert.equal(resolved.status, 200);
    const viewerList = await call(viewer, 'GET', '/api/problem-reports/mine');
    assert.equal(viewerList.data.items[0].adminNote, 'رفع شد؛ ممنون');
    assert.equal(viewerList.data.items[0].statusLabel, 'رفع شد');
  } finally {
    child.kill();
    removeTempDatabase(databasePath);
  }
});
