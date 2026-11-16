#!/usr/bin/env node
// آزمون بار روی دادهٔ بزرگ (آمادگی انتشار، فاز ۷، ردیف ۱۴۴).
//
//   node scripts/load-run.mjs <backup.bak> [--levels 1,5,10,25,50] [--seconds 15]
//
// سرور واقعی با پایگاه تازه در پوشهٔ موقت، بکاپ پارسیان از مسیر HTTP خود برنامه، بعد برای هر
// سطح هم‌زمانی چند «حسابدار مجازی» که هر کدام پشت سر هم کار روزمره را تکرار می‌کنند:
// باز کردن برنامه (bootstrap)، اشخاص، دفتر اسناد، تراز آزمایشی، صف حسابدار، تراکنش‌ها، گزارش
// ماه، و هر هشت درخواست یک ثبت تراکنش (نوشتن، با Idempotency-Key).
//
// برای هر سطح: درخواست در ثانیه، صدک ۵۰ و ۹۵ و ۹۹ زمان پاسخ، و خطا. سقف درخواست هر کاربر
// (RATE_LIMIT_*) برای همین سرور آزمایشی بالا برده می‌شود، چون همهٔ کاربرهای مجازی با یک حساب
// وارد می‌شوند؛ سقف واقعی هر کاربر ۶۰۰ خواندن و ۱۲۰ نوشتن در دقیقه است و جدا آزموده شده
// (test/security-hardening.test.js). هیچ دادهٔ بکاپی چاپ نمی‌شود.

import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { client } from './lib/http-client.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => { const index = args.indexOf(`--${name}`); return index >= 0 ? args[index + 1] : fallback; };
const file = args.find((arg, index) => !arg.startsWith('--') && !args[index - 1]?.startsWith('--'));
const levels = String(option('levels', '1,5,10,25,50')).split(',').map(Number).filter((n) => n > 0);
const seconds = Number(option('seconds', 15)) || 15;
if (!file || !fs.existsSync(file)) { console.error('مسیر بکاپ پارسیان را بده: node scripts/load-run.mjs <backup.bak>'); process.exit(2); }

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'hesab-yar-load-'));
// همیشه حرف، رقم و نشانه دارد؛ رمز تصادفی خالی از رقم را قاعدهٔ قوت رمز رد می‌کرد و مدیر ساخته نمی‌شد.
const password = `Hy7-${randomBytes(18).toString('hex')}`;
const child = spawn(process.execPath, ['server/index.js'], {
  cwd: root,
  env: {
    ...process.env, PORT: '0', NODE_ENV: 'test', DATABASE_PATH: path.join(work, 'load.db'), ADMIN_USERNAME: 'load-owner', ADMIN_PASSWORD: password, SEED_DEMO: 'false',
    MIGRATION_SNAPSHOTS: 'off', RATE_LIMIT_USER_PER_MINUTE: '1000000', RATE_LIMIT_USER_MUTATIONS_PER_MINUTE: '1000000', RATE_LIMIT_ANONYMOUS_PER_MINUTE: '1000000',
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

const percentile = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] : 0);

try {
  const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'load-owner', password }) });
  const auth = await login.json();
  if (!login.ok) throw new Error(`ورود نشد: ${JSON.stringify(auth)}`);
  const headers = { cookie: login.headers.getSetCookie().map((value) => value.split(';')[0]).join('; '), 'x-csrf-token': auth.csrfToken, 'x-workspace-id': auth.workspace?.id };

  // ورود بکاپ، با نوع «دارایی» برای کل‌های نیازمند انتخاب (فقط برای اندازه‌گیری).
  const buffer = fs.readFileSync(file);
  const upload = (kolTypes = {}) => {
    const form = new FormData();
    form.append('file', new Blob([buffer]), 'load.bak');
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

  // صندوق پیش از نوشتن‌ها پول داشته باشد تا نگهبان مانده ثبت‌ها را نگه ندارد.
  // هر ثبت متن و مبلغ خودش را دارد؛ ثبت یکسان را نگهبان «شاید تکراری» درست با ۴۰۹ نگه می‌دارد.
  // اندازه‌گیری با http و keep-alive، نه fetch (scripts/lib/http-client.mjs).
  const http = client(base, { maxSockets: Math.max(...levels) + 4 });
  let serial = 0;
  const write = (amount, type) => { serial += 1; return http.request('POST', '/api/transactions', {
    headers: { ...headers, 'idempotency-key': randomUUID() },
    body: ({ transcript: `آزمون بار ${type} ${serial}`, transactions: [{ amount: amount + serial, type, category: type === 'income' ? 'فروش' : 'هزینه', rawText: `آزمون بار ${type} شمارهٔ ${serial}`, occurredAt: new Date().toISOString() }] }),
  }); };
  const seeded = await write(5_000_000_000, 'income');
  if (!seeded.ok) throw new Error(`پر کردن صندوق نشد: ${seeded.status} ${seeded.body.toString()}`);

  const reads = ['/api/bootstrap', '/api/contacts', '/api/accounting/journal', '/api/accounting/trial-balance', '/api/financial-events/review-queue', '/api/transactions', '/api/reports?range=month'];
  const results = [];
  for (const users of levels) {
    const latencies = [];
    const byRoute = new Map();
    let errors = 0;
    let requests = 0;
    const errorSamples = new Map();
    const until = performance.now() + seconds * 1000;
    const worker = async (offset) => {
      let step = offset;
      while (performance.now() < until) {
        const isWrite = step % 8 === 7;
        const route = isWrite ? 'POST /api/transactions' : reads[step % reads.length];
        const start = performance.now();
        try {
          const response = isWrite ? await write(10_000, 'expense') : await http.request('GET', route, { headers });
          if (!response.ok && process.env.LOAD_DEBUG && !globalThis.shownError) { globalThis.shownError = true; console.error('DEBUG', response.status, response.body.toString().slice(0, 400)); }
          if (!response.ok) { errors += 1; errorSamples.set(`${route} ${response.status}`, (errorSamples.get(`${route} ${response.status}`) || 0) + 1); }
        } catch (error) { errors += 1; errorSamples.set(`${route} ${error.code || error.message}`, 1); }
        const elapsed = performance.now() - start;
        latencies.push(elapsed);
        if (!byRoute.has(route)) byRoute.set(route, []);
        byRoute.get(route).push(elapsed);
        requests += 1;
        step += 1;
      }
    };
    const started = performance.now();
    await Promise.all(Array.from({ length: users }, (_, index) => worker(index)));
    const wall = (performance.now() - started) / 1000;
    latencies.sort((a, b) => a - b);
    const slowest = [...byRoute].map(([route, list]) => [route, percentile(list.sort((a, b) => a - b), 95)]).sort((a, b) => b[1] - a[1])[0];
    results.push({ users, requests, rps: requests / wall, p50: percentile(latencies, 50), p95: percentile(latencies, 95), p99: percentile(latencies, 99), errors, slowest, errorSamples: [...errorSamples].slice(0, 3) });
  }

  const journal = importedBody.journals || {};
  console.log(`# آزمون بار — ${new Date().toISOString().slice(0, 10)}\n`);
  console.log(`- دستگاه: ${os.cpus()[0]?.model || '?'}، ${os.cpus().length} هسته، Node ${process.version}؛ سرور یک فرایند Node و SQLite محلی`);
  console.log(`- داده: بکاپ پارسیان ${Math.round(buffer.length / 1024 / 1024)} مگابایت؛ ${journal.entries ?? '?'} سند، ${importedBody.analytics ?? '?'} تفصیلی`);
  console.log(`- هر سطح ${seconds} ثانیه؛ هر کاربر مجازی بی‌وقفه: ${reads.length} خواندن و یک ثبت در هر ۸ درخواست\n`);
  console.log('| کاربر هم‌زمان | درخواست | در ثانیه | صدک ۵۰ (ms) | صدک ۹۵ (ms) | صدک ۹۹ (ms) | خطا | کندترین مسیر (صدک ۹۵) |');
  console.log('|---|---|---|---|---|---|---|---|');
  for (const row of results) {
    console.log(`| ${row.users} | ${row.requests} | ${row.rps.toFixed(1)} | ${Math.round(row.p50)} | ${Math.round(row.p95)} | ${Math.round(row.p99)} | ${row.errors}${row.errorSamples.length ? ` (${row.errorSamples.map(([key, count]) => `${key}×${count}`).join('، ')})` : ''} | \`${row.slowest?.[0]}\` ${Math.round(row.slowest?.[1] || 0)} |`);
  }
  http.close();
} finally { cleanup(); }
