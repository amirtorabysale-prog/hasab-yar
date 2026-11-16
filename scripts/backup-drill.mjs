#!/usr/bin/env node
// تمرین بازیابی پشتیبان روی دادهٔ واقعی (آمادگی انتشار، فاز ۲، ردیف ۱۲۰).
//
//   node scripts/backup-drill.mjs <backup.bak>
//
// سرور واقعی با پایگاه تازه در پوشهٔ موقت، بکاپ پارسیان از مسیر HTTP خود برنامه، چند ثبت
// تازه، و بعد همان کاری که روز حادثه انجام می‌شود، همه از مسیرهای HTTP برنامه:
//   ۱. پشتیبان رمزدار از دفتر مبدأ (`/api/backups/export`).
//   ۲. بازیابی در یک دفتر تازه و مقایسهٔ جدول به جدول با مبدأ.
//   ۳. خراب کردن دفتر مبدأ (ثبت‌های تازه پس از پشتیبان) و بازیابی روی خودش.
//   ۴. رمز نادرست و فایل دست‌خورده: باید رد شوند و دفتر دست نخورد.
//   ۵. هر دو زنجیرهٔ hash پس از همهٔ این‌ها.
// مقایسه با خواندن مستقیم فایل SQLite هر دفتر است (فقط خواندن)، نه با پاسخ برنامه؛ پس
// جدولی که پشتیبان اصلاً نمی‌برد هم دیده می‌شود. خروجی فقط نام جدول و شمار ردیف دارد و
// هیچ دادهٔ بکاپی چاپ نمی‌کند.

import { spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { client } from './lib/http-client.mjs';

const file = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
if (!file || !fs.existsSync(file)) { console.error('مسیر بکاپ پارسیان را بده: node scripts/backup-drill.mjs <backup.bak>'); process.exit(2); }

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'hesab-yar-drill-'));
const databasePath = path.join(work, 'drill.db');
const password = `Hy7-${randomBytes(18).toString('hex')}`;
const passphrase = `drill-${randomBytes(12).toString('hex')}`;
const child = spawn(process.execPath, ['server/index.js'], {
  cwd: root,
  env: {
    ...process.env, PORT: '0', NODE_ENV: 'test', DATABASE_PATH: databasePath, ADMIN_USERNAME: 'drill-owner', ADMIN_PASSWORD: password, SEED_DEMO: 'false',
    MIGRATION_SNAPSHOTS: 'off', BACKUP_ENCRYPTION_KEY: '',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let output = '';
const port = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`سرور بالا نیامد: ${output}`)), 60_000);
  child.stdout.on('data', (chunk) => { output += chunk; const match = output.match(/listening on port (\d+)/); if (match) { clearTimeout(timer); resolve(Number(match[1])); } });
  child.stderr.on('data', (chunk) => { output += chunk; });
  child.on('exit', (code) => { clearTimeout(timer); reject(new Error(`سرور با کد ${code} بیرون رفت: ${output}`)); });
});
const base = `http://127.0.0.1:${port}`;
const cleanup = () => { child.kill(); try { fs.rmSync(work, { recursive: true, force: true }); } catch { /* پوشهٔ موقت */ } };

// فهرست جدول‌های پشتیبان از خود کد، با پایگاه موقت جدا تا import آن دفتر تمرین را باز نکند.
process.env.DATABASE_PATH = path.join(work, 'lists.db');
process.env.MIGRATION_SNAPSHOTS = 'off';
const { FINANCIAL_BACKUP_TABLES, EXTENDED_BACKUP_TABLES, BACKUP_EXCLUDED_TABLES } = await import(pathToFileURL(path.join(root, 'server/db/backup.js')).href);
const backedUp = new Set([...FINANCIAL_BACKUP_TABLES, ...EXTENDED_BACKUP_TABLES]);

const workspaceFile = (id) => (id === 'primary' ? databasePath : path.join(work, 'workspaces', `${id}.sqlite`));
const canonical = (_key, value) => (value instanceof Uint8Array ? `0x${Buffer.from(value).toString('hex')}` : typeof value === 'bigint' ? value.toString() : value);

/** اثرانگشت هر جدول دفتر: شمار ردیف و hash ردیف‌های مرتب‌شده. ترتیب درج اثری ندارد. */
function fingerprint(workspaceId) {
  const database = new DatabaseSync(workspaceFile(workspaceId), { readOnly: true });
  try {
    const tables = database.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((row) => row.name);
    const result = new Map();
    for (const table of tables) {
      const rows = database.prepare(`SELECT * FROM "${table}"`).all().map((row) => JSON.stringify(row, canonical)).sort();
      result.set(table, { rows: rows.length, hash: createHash('sha256').update(rows.join('\n')).digest('hex') });
    }
    return result;
  } finally { database.close(); }
}

/** جدول‌هایی که میان دو اثرانگشت فرق دارند، فقط از میان `tables`. */
function differences(before, after, tables) {
  const changed = [];
  for (const table of tables) {
    const a = before.get(table);
    const b = after.get(table);
    if ((a?.rows || 0) === 0 && (b?.rows || 0) === 0) continue;
    if (a?.hash !== b?.hash) changed.push({ table, before: a?.rows ?? null, after: b?.rows ?? null });
  }
  return changed;
}

const problems = [];
const check = (ok, message) => { if (!ok) problems.push(message); return ok; };

try {
  const login = async () => {
    const response = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'drill-owner', password }) });
    const auth = await response.json();
    if (!response.ok) throw new Error(`ورود نشد: ${JSON.stringify(auth)}`);
    return { cookie: response.headers.getSetCookie().map((value) => value.split(';')[0]).join('; '), 'x-csrf-token': auth.csrfToken, 'x-workspace-id': auth.workspace?.id };
  };
  let headers = await login();
  const sourceId = headers['x-workspace-id'];
  const inWorkspace = (id) => ({ ...headers, 'x-workspace-id': id });

  // ── دفتر مبدأ: بکاپ پارسیان و چند ثبت تازه ──
  const buffer = fs.readFileSync(file);
  const upload = (kolTypes = {}) => {
    const form = new FormData();
    form.append('file', new Blob([buffer]), 'drill.bak');
    form.append('amountUnit', 'rial');
    form.append('kolTypes', JSON.stringify(kolTypes));
    return fetch(`${base}/api/import/parsian-backup/commit`, { method: 'POST', headers, body: form });
  };
  let imported = await upload();
  if (imported.status === 400) {
    const body = await imported.json();
    imported = await upload(Object.fromEntries((body.details?.pendingKolTypes || []).map((choice) => [choice.code, 'asset'])));
  }
  if (!imported.ok) throw new Error(`ورود بکاپ نشد: ${imported.status} ${await imported.text()}`);
  const importedBody = await imported.json();

  let serial = 0;
  const write = async (workspaceId, amount, type) => {
    serial += 1;
    const response = await fetch(`${base}/api/transactions`, {
      method: 'POST', headers: { ...inWorkspace(workspaceId), 'content-type': 'application/json', 'idempotency-key': randomUUID() },
      body: JSON.stringify({ transcript: `تمرین بازیابی ${type} ${serial}`, transactions: [{ amount: amount + serial, type, category: type === 'income' ? 'فروش' : 'هزینه', rawText: `تمرین بازیابی ${type} شمارهٔ ${serial}`, occurredAt: new Date().toISOString() }] }),
    });
    if (!response.ok) throw new Error(`ثبت تراکنش نشد: ${response.status} ${await response.text()}`);
  };
  await write(sourceId, 5_000_000_000, 'income');
  for (let index = 0; index < 5; index += 1) await write(sourceId, 1_000_000, 'expense');

  const probeClient = client(base);
  /** کار را اجرا می‌کند و هم‌زمان بیشترین انتظار `/api/health` را می‌سنجد (قفل سرور). */
  const timed = async (job) => {
    let worst = 0;
    let probing = true;
    const probe = (async () => {
      while (probing) {
        const start = performance.now();
        await probeClient.request('GET', '/api/health').catch(() => null);
        worst = Math.max(worst, performance.now() - start);
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
    })();
    const start = performance.now();
    const value = await job();
    const ms = performance.now() - start;
    probing = false;
    await probe;
    return { value, ms, worst };
  };

  // ── ۱. پشتیبان ──
  const source = fingerprint(sourceId);
  const exported = await timed(async () => {
    const response = await fetch(`${base}/api/backups/export`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ passphrase }) });
    if (!response.ok) throw new Error(`پشتیبان گرفته نشد: ${response.status} ${await response.text()}`);
    return Buffer.from(await response.arrayBuffer());
  });
  const backup = exported.value;
  const afterExport = differences(source, fingerprint(sourceId), [...backedUp]);
  check(afterExport.length === 0, `گرفتن پشتیبان دفتر مبدأ را عوض کرد: ${afterExport.map((item) => item.table).join('، ')}.`);

  const restore = (workspaceId, bytes, secret, confirmation = 'بازیابی دفتر') => {
    const form = new FormData();
    form.append('backup', new Blob([bytes]), 'drill.hybackup');
    form.append('passphrase', secret);
    form.append('confirmation', confirmation);
    return fetch(`${base}/api/backups/restore`, { method: 'POST', headers: inWorkspace(workspaceId), body: form });
  };

  // ── ۲. بازیابی در دفتر تازه ──
  const created = await fetch(`${base}/api/workspaces`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'دفتر تمرین بازیابی' }) });
  if (!created.ok) throw new Error(`دفتر تازه ساخته نشد: ${created.status} ${await created.text()}`);
  const targetId = (await created.json()).workspace.id;
  const toFresh = await timed(async () => {
    const response = await restore(targetId, backup, passphrase);
    if (!response.ok) throw new Error(`بازیابی در دفتر تازه نشد: ${response.status} ${await response.text()}`);
    return response.json();
  });
  headers = await login();
  const target = fingerprint(targetId);
  const comparable = [...backedUp].filter((table) => table !== 'audit_log');
  const freshDiff = differences(source, target, comparable);
  // دفتر کار: همهٔ ردیف‌های مبدأ باید در مقصد باشند؛ مقصد ردیف‌های خودش و ردیف «restore» را هم دارد.
  const auditIds = (id) => { const database = new DatabaseSync(workspaceFile(id), { readOnly: true }); try { return new Set(database.prepare('SELECT id FROM audit_log').all().map((row) => row.id)); } finally { database.close(); } };
  const sourceAudit = auditIds(sourceId);
  const targetAudit = auditIds(targetId);
  const missingAudit = [...sourceAudit].filter((id) => !targetAudit.has(id)).length;
  check(missingAudit === 0, `${missingAudit} ردیف دفتر کار مبدأ در دفتر بازیابی‌شده نیست.`);
  check(freshDiff.length === 0, `بازیابی در دفتر تازه در ${freshDiff.length} جدول با مبدأ فرق دارد.`);

  // جدول‌های دفتر مبدأ که ردیف دارند ولی در هیچ فهرست پشتیبان نیستند.
  const uncovered = [...source].filter(([table, info]) => info.rows > 0 && !backedUp.has(table) && !BACKUP_EXCLUDED_TABLES[table])
    .map(([table, info]) => ({ table, rows: info.rows, inTarget: target.get(table)?.rows ?? null }));

  // ── ۳. حادثه در دفتر مبدأ و بازیابی روی خودش ──
  for (let index = 0; index < 3; index += 1) await write(sourceId, 2_000_000, 'expense');
  const damaged = fingerprint(sourceId);
  check(differences(source, damaged, comparable).length > 0, 'ثبت‌های پس از پشتیبان دفتر را عوض نکردند؛ تمرین حادثه بی‌معناست.');

  // ── ۴. رمز نادرست و فایل دست‌خورده، پیش از بازیابی درست ──
  const wrong = await restore(sourceId, backup, `${passphrase}-x`);
  const envelope = JSON.parse(backup.toString('utf8'));
  const cipherBytes = Buffer.from(envelope.ciphertext, 'base64');
  cipherBytes[Math.floor(cipherBytes.length / 2)] ^= 1;
  const tampered = await restore(sourceId, Buffer.from(JSON.stringify({ ...envelope, ciphertext: cipherBytes.toString('base64') })), passphrase);
  const unconfirmed = await restore(sourceId, backup, passphrase, 'بله');
  check(wrong.status === 400, `رمز نادرست ${wrong.status} گرفت، نه ۴۰۰.`);
  check(tampered.status === 400, `فایل دست‌خورده ${tampered.status} گرفت، نه ۴۰۰.`);
  check(unconfirmed.status === 400, `بازیابی بی عبارت تأیید ${unconfirmed.status} گرفت، نه ۴۰۰.`);
  const afterRejected = differences(damaged, fingerprint(sourceId), [...backedUp]);
  check(afterRejected.length === 0, `بازیابی ردشده دفتر را عوض کرد: ${afterRejected.map((item) => item.table).join('، ')}.`);

  const inPlace = await timed(async () => {
    const response = await restore(sourceId, backup, passphrase);
    if (!response.ok) throw new Error(`بازیابی روی دفتر مبدأ نشد: ${response.status} ${await response.text()}`);
    return response.json();
  });
  headers = await login();
  const recovered = fingerprint(sourceId);
  const inPlaceDiff = differences(source, recovered, comparable);
  check(inPlaceDiff.length === 0, `بازیابی روی دفتر مبدأ در ${inPlaceDiff.length} جدول با لحظهٔ پشتیبان فرق دارد.`);
  const checkpoints = fs.existsSync(path.join(work, 'backups')) ? fs.readdirSync(path.join(work, 'backups')).filter((name) => name.includes('-pre-restore-')) : [];
  check(checkpoints.length === 2, `انتظار دو پشتیبان «پیش از بازیابی» بود، ${checkpoints.length} پیدا شد.`);

  // ── ۵. زنجیره‌ها ──
  const chainResponse = await fetch(`${base}/api/security/audit-chain`, { headers });
  const chains = chainResponse.ok ? (await chainResponse.json()).items : [];
  check(chainResponse.ok, `سنجش زنجیره ${chainResponse.status} گرفت.`);
  for (const item of chains) check(item.ok, `زنجیرهٔ دفتر ${item.workspaceId === sourceId ? 'مبدأ' : 'تازه'} شکسته است (${item.auditLog.reason || item.financialEvents.reason}).`);

  // دفتر بازیابی‌شده کار می‌کند: خواندن‌های اصلی و یک ثبت تازه. محیط «حرفه‌ای» ترجیح عضو
  // است (پایگاه کنترل) و با پشتیبان نمی‌آید؛ مالک دفتر تازه خودش انتخابش می‌کند.
  const experience = await fetch(`${base}/api/workspace/experience`, { method: 'PUT', headers: { ...inWorkspace(targetId), 'content-type': 'application/json' }, body: JSON.stringify({ experience: 'professional' }) });
  check(experience.ok, `انتخاب محیط حرفه‌ای در دفتر تازه ${experience.status} گرفت.`);
  for (const id of [sourceId, targetId]) {
    for (const route of ['/api/bootstrap', '/api/accounting/trial-balance', '/api/accounting/journal', '/api/contacts']) {
      const response = await fetch(`${base}${route}`, { headers: inWorkspace(id) });
      check(response.ok, `${route} در دفتر ${id === sourceId ? 'مبدأ' : 'تازه'} پس از بازیابی ${response.status} گرفت.`);
    }
    await write(id, 3_000_000, 'expense');
  }

  const journal = importedBody.journals || {};
  const label = (list) => (list.length ? list.map((item) => `\`${item.table}\` (${item.before ?? 'نبود'} → ${item.after ?? 'نبود'})`).join('، ') : 'هیچ');
  const total = [...source].filter(([table]) => backedUp.has(table)).reduce((sum, [, info]) => sum + info.rows, 0);
  console.log(`# تمرین بازیابی پشتیبان — ${new Date().toISOString().slice(0, 10)}\n`);
  console.log(`- دستگاه: ${os.cpus()[0]?.model || '?'}، Node ${process.version}`);
  console.log(`- داده: بکاپ پارسیان ${Math.round(buffer.length / 1024 / 1024)} مگابایت؛ ${journal.entries ?? '?'} سند، ${importedBody.analytics ?? '?'} تفصیلی؛ ${total} ردیف در ${[...source].filter(([table, info]) => backedUp.has(table) && info.rows).length} جدول پشتیبان`);
  console.log(`- فایل پشتیبان: ${(backup.length / 1024 / 1024).toFixed(1)} مگابایت (سقف بازیابی ۳۰ مگابایت)`);
  console.log(`- گرفتن پشتیبان: ${Math.round(exported.ms)} ms؛ بیشترین انتظار /api/health: ${Math.round(exported.worst)} ms`);
  console.log(`- بازیابی در دفتر تازه: ${Math.round(toFresh.ms)} ms؛ بیشترین انتظار /api/health: ${Math.round(toFresh.worst)} ms`);
  console.log(`- بازیابی روی دفتر مبدأ: ${Math.round(inPlace.ms)} ms؛ بیشترین انتظار /api/health: ${Math.round(inPlace.worst)} ms`);
  console.log(`- جدول‌های متفاوت، دفتر تازه در برابر مبدأ: ${label(freshDiff)}`);
  console.log(`- جدول‌های متفاوت، مبدأ پس از حادثه و بازیابی در برابر لحظهٔ پشتیبان: ${label(inPlaceDiff)}`);
  console.log(`- دفتر کار: ${sourceAudit.size} ردیف در مبدأ هنگام بازیابی، ${missingAudit} گم‌شده در دفتر تازه`);
  console.log(`- زنجیره‌ها: ${chains.map((item) => `${item.workspaceId === sourceId ? 'مبدأ' : 'تازه'}: دفتر کار ${item.auditLog.ok ? 'سالم' : 'شکسته'} (${item.auditLog.checked} ردیف)، دفتر رویداد ${item.financialEvents.ok ? 'سالم' : 'شکسته'} (${item.financialEvents.checked} ردیف)`).join('؛ ')}`);
  console.log(`- رمز نادرست: ${wrong.status}؛ فایل دست‌خورده: ${tampered.status}؛ بی عبارت تأیید: ${unconfirmed.status}`);
  console.log(`- پشتیبان «پیش از بازیابی» روی دیسک: ${checkpoints.length}`);
  console.log(`- جدول‌های دارای ردیف که در پشتیبان نیستند: ${uncovered.length ? uncovered.map((item) => `\`${item.table}\` (${item.rows} در مبدأ، ${item.inTarget ?? 'نبود'} در دفتر تازه)`).join('، ') : 'هیچ'}`);
  console.log(`\n**نتیجه:** ${problems.length ? `${problems.length} ایراد` : 'بی ایراد'}`);
  for (const problem of problems) console.log(`- ${problem}`);
  probeClient.close();
  process.exitCode = problems.length ? 1 : 0;
} finally { cleanup(); }
