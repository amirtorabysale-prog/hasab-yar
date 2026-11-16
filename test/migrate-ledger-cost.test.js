// `migrateAccountingLedger` پیش از هر گزارش و فهرست سند اجرا می‌شود (آمادگی انتشار، فاز ۷، ردیف ۱۴۴).
//
// پیش از ۲۵ آبان ۱۴۰۵ برای هر حساب و هر تراکنش یک پرس‌وجوی جدا می‌زد و حساب‌های با ماندهٔ اول
// دورهٔ صفر را هر بار به همگام‌سازی سند افتتاحیه می‌فرستاد. روی بکاپ ۱۴۰۳ با ۳۰۰ تراکنش هر
// فراخوانی ۲۵ ms بود و آزمون بار سرور را در ۵۴ درخواست در ثانیه پر می‌کرد.
//
// خانواده: تراکنش بی‌سند سند می‌گیرد؛ حساب با ماندهٔ اول دورهٔ غیرصفر و بی‌سند سند افتتاحیه
// می‌گیرد؛ حساب با ماندهٔ صفر سند نمی‌گیرد؛ تراکنش حذف‌شده، تخصیص‌یافته و منتظر تأیید سند
// نمی‌گیرند؛ اجرای دوباره چیزی تکرار نمی‌سازد؛ و شمار پرس‌وجوها با شمار حساب و تراکنش بالا
// نمی‌رود. دادهٔ آزمون ساختگی است.

import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { tempDatabase, removeTempDatabase } from './helpers/tempPath.js';

const databasePath = tempDatabase('migrate-ledger-cost');
process.env.DATABASE_PATH = databasePath;
process.env.ADMIN_USERNAME = 'migrate-owner';
process.env.ADMIN_PASSWORD = 'Migrate-strong-password-8812';
const tag = `migrate-ledger-cost=${process.pid}`;
const database = await import(`../server/db.js?${tag}`);
const accounting = await import(`../server/accounting.js?${tag}`);
database.ensureAdmin();
const owner = database.authenticateUser('migrate-owner', 'Migrate-strong-password-8812');
const inWorkspace = (workspace, callback) => database.runInWorkspace(workspace.id, { role: 'owner', userId: owner.id }, callback);
const db = () => database.activeWorkspaceDatabase();
test.after(() => removeTempDatabase(databasePath));

/** شمار prepare در یک فراخوانی. */
function preparesDuring(work) {
  const connection = db();
  const original = connection.prepare;
  let count = 0;
  connection.prepare = function counted(sql) { count += 1; return original.call(this, sql); };
  try { work(); } finally { connection.prepare = original; }
  return count;
}

function seed(accounts, transactions) {
  const insertAccount = db().prepare("INSERT INTO accounts (id,name,kind,opening_balance,active) VALUES (?,?,'bank',0,1)");
  for (let index = 0; index < accounts; index += 1) insertAccount.run(`zero-${randomUUID()}`, `حساب صفر ${index}`);
  database.insertTransactions({ transcript: 'دریافت‌ها', transactions: Array.from({ length: transactions }, (_, index) => ({
    amount: 100_000 + index, type: 'income', category: 'فروش', rawText: `فروش شمارهٔ ${index}`, occurredAt: '2026-10-20T08:00:00.000Z',
  })) });
}

test('شمار پرس‌وجوها با شمار حساب و تراکنش بالا نمی‌رود', () => {
  const small = database.createWorkspace(owner.id, { name: 'دفتر کوچک', profileType: 'business' });
  const large = database.createWorkspace(owner.id, { name: 'دفتر بزرگ', profileType: 'business' });
  let smallCount = 0;
  let largeCount = 0;
  inWorkspace(small, () => { seed(2, 5); accounting.migrateAccountingLedger(db()); smallCount = preparesDuring(() => accounting.migrateAccountingLedger(db())); });
  inWorkspace(large, () => { seed(60, 200); accounting.migrateAccountingLedger(db()); largeCount = preparesDuring(() => accounting.migrateAccountingLedger(db())); });
  // پیش از اصلاح: هر حساب و هر تراکنش دست‌کم یک prepare؛ دفتر بزرگ صدها بیشتر از کوچک.
  assert.ok(largeCount <= smallCount + 5, `کوچک ${smallCount}، بزرگ ${largeCount}`);
});

test('کار مانده همان است: تراکنش بی‌سند و ماندهٔ افتتاحیهٔ غیرصفر سند می‌گیرند، بقیه نه', () => {
  const workspace = database.createWorkspace(owner.id, { name: 'دفتر کار مانده', profileType: 'business' });
  inWorkspace(workspace, () => {
    seed(3, 4);
    const journalOf = (id) => db().prepare("SELECT count(*) n FROM journal_entries WHERE source_type='transaction' AND source_id=?").get(id).n;
    const openingOf = (id) => db().prepare("SELECT count(*) n FROM journal_entries WHERE source_type='opening_balance' AND source_id=?").get(id).n;
    const [first, second, third, fourth] = db().prepare("SELECT id FROM transactions ORDER BY occurred_at,id").all().map((row) => row.id);
    // سند یکی از تراکنش‌ها گم شده (دفتر پیش از قابلیت سند، یا ترمیم دستی).
    for (const table of ['journal_lines']) db().prepare(`DELETE FROM ${table} WHERE entry_id IN (SELECT id FROM journal_entries WHERE source_type='transaction' AND source_id=?)`).run(first);
    db().prepare("DELETE FROM journal_entries WHERE source_type='transaction' AND source_id=?").run(first);
    // منفی‌ها: حذف‌شده، تخصیص‌یافته و منتظر تأیید، بی‌سند می‌مانند.
    for (const [id, update] of [[second, "status='deleted'"], [third, "status='allocated'"], [fourth, 'journal_deferred=1']]) {
      db().prepare(`DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE source_type='transaction' AND source_id=?)`).run(id);
      db().prepare("DELETE FROM journal_entries WHERE source_type='transaction' AND source_id=?").run(id);
      db().prepare(`UPDATE transactions SET ${update} WHERE id=?`).run(id);
    }
    // حساب با ماندهٔ اول دوره ولی بی سند افتتاحیه (ساختهٔ دست یا دفتر قدیمی).
    db().prepare("INSERT INTO accounts (id,name,kind,opening_balance,active) VALUES ('opening-without-entry','بانک قدیمی','bank',2500000,1)").run();
    const zero = db().prepare("SELECT id FROM accounts WHERE id LIKE 'zero-%' LIMIT 1").get().id;

    accounting.migrateAccountingLedger(db());
    assert.equal(journalOf(first), 1, 'تراکنش بی‌سند سند گرفت');
    assert.equal(journalOf(second), 0, 'حذف‌شده نه');
    assert.equal(journalOf(third), 0, 'تخصیص‌یافته نه');
    assert.equal(journalOf(fourth), 0, 'منتظر تأیید نه');
    assert.equal(openingOf('opening-without-entry'), 1, 'ماندهٔ افتتاحیهٔ غیرصفر سند گرفت');
    assert.equal(openingOf(zero), 0, 'مانده صفر سند نمی‌گیرد');

    const entries = db().prepare('SELECT count(*) n FROM journal_entries').get().n;
    accounting.migrateAccountingLedger(db());
    assert.equal(db().prepare('SELECT count(*) n FROM journal_entries').get().n, entries, 'اجرای دوباره چیزی تکرار نمی‌سازد');
  });
});
