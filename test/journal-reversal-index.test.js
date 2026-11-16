// «این سند برگشت خورده؟» با نمایه جواب می‌گیرد، نه با خواندن کل دفتر اسناد.
//
// ۲۵ آبان ۱۴۰۵: `/api/financial-dna` روی دفتر واردشده از بکاپ پارسیان (۹۰۵ سند) ۴۱۴ میلی‌ثانیه
// بود. ریشه: `NOT EXISTS (SELECT 1 FROM journal_entries r WHERE r.reverses_entry_id=j.id)` برای
// هر سطر سند کل جدول اسناد را می‌خواند، چون روی `reverses_entry_id` نمایه‌ای نبود. همین شرط
// در بیست پرس‌وجوی دیگر هم هست (کارت طرف حساب، بستن سال، صف حسابدار، یادگیری از سابقه).
//
// آزمون زمان نمی‌سنجد (به بار دستگاه وابسته است)؛ نقشهٔ اجرای SQLite را می‌سنجد.
// خانواده: جست‌وجوی مستقیم، NOT EXISTS همبسته، و خود پرس‌وجوی DNA.
// منفی: نمایه سندهای بی‌برگشت را نگه نمی‌دارد (جزئی است).

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tempDatabase, removeTempDatabase } from './helpers/tempPath.js';

const databasePath = tempDatabase('reversal-index');
process.env.DATABASE_PATH = databasePath;
process.env.ADMIN_USERNAME = 'index-owner';
process.env.ADMIN_PASSWORD = 'x-strong-password-1234';

const database = await import(`../server/db.js?reversal-index=${process.pid}`);
database.ensureAdmin();
const owner = database.authenticateUser('index-owner', 'x-strong-password-1234');
const workspace = database.createWorkspace(owner.id, { name: 'دفتر نمایه', profileType: 'business' });
const inWorkspace = (callback) => database.runInWorkspace(workspace.id, { role: 'owner', userId: owner.id }, callback);
const db = () => database.activeWorkspaceDatabase();
const plan = (sql) => db().prepare(`EXPLAIN QUERY PLAN ${sql}`).all().map((row) => row.detail);
test.after(() => removeTempDatabase(databasePath));

test('جست‌وجوی مستقیم برگشت یک سند از نمایه می‌آید', () => inWorkspace(() => {
  const steps = plan("SELECT 1 FROM journal_entries WHERE reverses_entry_id='x'");
  assert.ok(steps.some((step) => /idx_journal_entries_reverses/.test(step)), steps.join(' | '));
  assert.ok(!steps.some((step) => /^SCAN/.test(step)), steps.join(' | '));
}));

test('NOT EXISTS همبسته، همان شکلی که بیست پرس‌وجو دارند، جدول اسناد را کامل نمی‌خواند', () => inWorkspace(() => {
  const steps = plan(`SELECT j.id FROM journal_entries j WHERE j.occurred_at>='2024'
    AND NOT EXISTS (SELECT 1 FROM journal_entries r WHERE r.reverses_entry_id=j.id)`);
  assert.ok(steps.some((step) => /SEARCH r USING .*idx_journal_entries_reverses/.test(step)), steps.join(' | '));
  assert.ok(!steps.some((step) => /^SCAN r\b/.test(step)), steps.join(' | '));
}));

test('پرس‌وجوی DNA دفتر واردشده برای هر سطر کل اسناد را نمی‌خواند', () => inWorkspace(() => {
  const source = readFileSync(new URL('../server/db/insights.js', import.meta.url), 'utf8');
  const sql = source.slice(source.indexOf('SELECT l.entry_id AS entryId,j.occurred_at'), source.indexOf('GROUP BY l.entry_id,a.id') + 'GROUP BY l.entry_id,a.id'.length);
  assert.ok(sql.includes('reverses_entry_id'), 'پرس‌وجوی DNA در server/db/insights.js پیدا نشد');
  db().exec('CREATE TABLE IF NOT EXISTS parsian_imported_entries (entry_id TEXT PRIMARY KEY)');
  const steps = plan(sql);
  assert.ok(!steps.some((step) => /^SCAN r\b/.test(step)), steps.join(' | '));
}));

test('منفی: نمایه جزئی است و سند بی‌برگشت در آن نیست', () => inWorkspace(() => {
  const sql = db().prepare("SELECT sql FROM sqlite_master WHERE type='index' AND name='idx_journal_entries_reverses'").get()?.sql || '';
  assert.match(sql, /WHERE reverses_entry_id IS NOT NULL/i);
}));
