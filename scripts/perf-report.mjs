#!/usr/bin/env node
// گزارش عملکرد روی دادهٔ بزرگ (آمادگی انتشار، فاز ۵، ردیف ۳۴).
//
//   node scripts/perf-report.mjs <backup.bak> [--runs 3]
//
// سرور واقعی را با پایگاه تازه در پوشهٔ موقت بالا می‌آورد، بکاپ پارسیان را از همان مسیر HTTP
// برنامه وارد می‌کند و بعد هر مسیر GET بی‌پارامتر را چند بار می‌زند. دو چیز اندازه گرفته می‌شود:
//   ۱. زمان هر مسیر (میانه) و اندازهٔ پاسخ.
//   ۲. قفل‌شدن سرور در ورود: هم‌زمان با ورود، /api/health هر ۵۰ میلی‌ثانیه زده می‌شود و
//      بیشترین تأخیرش یعنی بقیهٔ کاربرها چقدر بی‌جواب ماندند.
// هیچ چیزی جز پوشهٔ موقت نوشته نمی‌شود. خروجی جدول Markdown است و نام و دادهٔ بکاپ را چاپ
// نمی‌کند (docs: دادهٔ مشتری در مخزن نمی‌آید). نوع کل‌های «نیازمند انتخاب» برای اندازه‌گیری
// «دارایی» گذاشته می‌شود؛ این عدد گزارش است، نه دفتر درست.

import { spawn } from 'node:child_process';
import { client } from './lib/http-client.mjs';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const file = args.find((arg) => !arg.startsWith('--'));
const runs = Number(args[args.indexOf('--runs') + 1]) || 3;
if (!file || !fs.existsSync(file)) { console.error('مسیر بکاپ پارسیان را بده: node scripts/perf-report.mjs <backup.bak>'); process.exit(2); }

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'hesab-yar-perf-'));
// همیشه حرف، رقم و نشانه دارد؛ رمز تصادفی خالی از رقم را قاعدهٔ قوت رمز رد می‌کرد و مدیر ساخته نمی‌شد.
const password = `Hy7-${randomBytes(18).toString('hex')}`;
const child = spawn(process.execPath, ['server/index.js'], {
  cwd: root,
  env: { ...process.env, PORT: '0', NODE_ENV: 'test', DATABASE_PATH: path.join(work, 'perf.db'), ADMIN_USERNAME: 'perf-owner', ADMIN_PASSWORD: password, SEED_DEMO: 'false' },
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

try {
  const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'perf-owner', password }) });
  const auth = await login.json();
  if (!login.ok) throw new Error(`ورود نشد: ${JSON.stringify(auth)}`);
  const session = { cookie: login.headers.getSetCookie().map((value) => value.split(';')[0]).join('; '), csrf: auth.csrfToken, workspace: auth.workspace?.id };
  const headers = { cookie: session.cookie, 'x-csrf-token': session.csrf, 'x-workspace-id': session.workspace };

  // ── ورود بکاپ، هم‌زمان با سنجش قفل سرور ──
  const buffer = fs.readFileSync(file);
  const upload = (kolTypes = {}) => {
    const form = new FormData();
    form.append('file', new Blob([buffer]), 'perf.bak');
    form.append('amountUnit', 'rial');
    form.append('kolTypes', JSON.stringify(kolTypes));
    return fetch(`${base}/api/import/parsian-backup/commit`, { method: 'POST', headers, body: form });
  };
  let first = await upload();
  let kolTypes = {};
  if (first.status === 400) {
    const body = await first.json();
    for (const choice of body.details?.pendingKolTypes || []) kolTypes[choice.code] = 'asset';
  } else if (!first.ok) throw new Error(`ورود نشد: ${first.status} ${await first.text()}`);
  // اندازه‌گیری با http و keep-alive، نه fetch (scripts/lib/http-client.mjs).
  const http = client(base);
  const probeClient = client(base);
  let worstHealth = 0;
  let probing = first.ok ? false : true;
  const probe = (async () => {
    while (probing) {
      const start = performance.now();
      await probeClient.request('GET', '/api/health').catch(() => null);
      worstHealth = Math.max(worstHealth, performance.now() - start);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  })();
  const importStart = performance.now();
  if (!first.ok) {
    first = await upload(kolTypes);
    if (!first.ok) throw new Error(`ورود نشد: ${first.status} ${await first.text()}`);
  }
  const importMs = performance.now() - importStart;
  probing = false;
  await probe;
  const imported = await first.json();

  // ── همهٔ مسیرهای GET بی‌پارامتر، از خود کد سرور ──
  const sources = [];
  const walk = (dir) => { for (const entry of fs.readdirSync(dir, { withFileTypes: true })) { const full = path.join(dir, entry.name); if (entry.isDirectory()) walk(full); else if (entry.name.endsWith('.js')) sources.push(full); } };
  walk(path.join(root, 'server'));
  const routes = [...new Set(sources.flatMap((source) => [...fs.readFileSync(source, 'utf8').matchAll(/app\.get\('(\/api\/[^':]+)'/g)].map((match) => match[1])))]
    .filter((route) => !/\/(auth\/logout|events\/stream)/.test(route)).sort();
  const rows = [];
  for (const route of routes) {
    const times = [];
    let status = 0;
    let bytes = 0;
    for (let run = 0; run < runs; run += 1) {
      const start = performance.now();
      const response = await http.request('GET', route, { headers });
      times.push(performance.now() - start);
      status = response.status;
      bytes = response.bytes;
    }
    times.sort((a, b) => a - b);
    rows.push({ route, status, median: times[Math.floor(times.length / 2)], worst: times.at(-1), bytes });
  }
  rows.sort((a, b) => b.median - a.median);

  const journal = imported.journals || {};
  console.log(`# گزارش عملکرد — ${new Date().toISOString().slice(0, 10)}\n`);
  console.log(`- دستگاه: ${os.cpus()[0]?.model || '?'}، ${os.cpus().length} هسته، Node ${process.version}`);
  console.log(`- داده: بکاپ پارسیان ${Math.round(buffer.length / 1024 / 1024)} مگابایت؛ ${journal.entries ?? '?'} سند، ${imported.analytics ?? '?'} تفصیلی، ${imported.ledgerAccounts ?? '?'} حساب`);
  console.log(`- ورود بکاپ (درخواست کامل): ${Math.round(importMs)} ms؛ بیشترین انتظار /api/health در همین مدت: ${Math.round(worstHealth)} ms`);
  console.log(`- هر مسیر ${runs} بار؛ میانه و بدترین\n`);
  console.log('| مسیر | وضعیت | میانه (ms) | بدترین (ms) | اندازهٔ فشرده (KB) |');
  console.log('|---|---|---|---|---|');
  for (const row of rows) console.log(`| \`${row.route}\` | ${row.status} | ${Math.round(row.median)} | ${Math.round(row.worst)} | ${(row.bytes / 1024).toFixed(1)} |`);
  http.close();
  probeClient.close();
} finally { cleanup(); }
