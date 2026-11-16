// ورود بکاپ پارسیان: هیچ نوشتن انبوهی بیرون از تراکنش نیست (آمادگی انتشار، فاز ۵، ردیف ۷).
//
// SQLite با WAL و synchronous پیش‌فرض، برای هر نوشتن بیرون از تراکنش یک fsync جدا می‌زند و
// better-sqlite3 همگام است: تا ورود تمام نشود، هیچ درخواست دیگری از هیچ کاربری جواب نمی‌گیرد.
// بکاپ ۱۴۰۳ (۹۰۵ سند، ۶۶۲ تفصیلی) با ۱۷۰۹ نوشتن تکی ۱۰ ثانیه سرور را قفل می‌کرد؛ پس از
// اصلاح ۲ ثانیه، با دفتر نتیجهٔ یکسان (docs/projects/readiness/performance.md).
//
// خانواده: تفصیلی‌ها، حساب‌های دفتر کل معین‌ها، نشان منشأ سند، سندها، کالا و فاکتور، چک،
// سوابق جانبی، موجودی، و فاز ب (بانک، صندوق، اشخاص). تنها نوشتن مجاز بیرون از تراکنش
// ردیف گزارش ورود است، که عمداً جداست تا شکست ورود هم ثبت بماند.
// منفی: سنجش دوره یک بار برای هر دوره است، ولی دورهٔ بسته هنوز کل ورود را رد می‌کند.
// دادهٔ آزمون ساختگی است.

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildParsianBackup } from './helpers/parsianBakFixture.js';
import { tempDatabase, removeTempDatabase } from './helpers/tempPath.js';

const databasePath = tempDatabase('parsian-import-tx');
process.env.DATABASE_PATH = databasePath;
process.env.ADMIN_USERNAME = 'import-tx-owner';
process.env.ADMIN_PASSWORD = 'x-strong-password-1234';

const tag = `parsian-import-tx=${process.pid}`;
const database = await import(`../server/db.js?${tag}`);
const { commitParsianBackup } = await import(`../server/parsianImport.js?${tag}`);
const { completeParsianImport } = await import(`../server/parsianPhaseB.js?${tag}`);
const { createJournalBatch, lockAccountingPeriod } = await import(`../server/accounting.js?${tag}`);
database.ensureAdmin();
const owner = database.authenticateUser('import-tx-owner', 'x-strong-password-1234');
const inWorkspace = (workspace, callback) => database.runInWorkspace(workspace.id, { role: 'owner', userId: owner.id }, callback);
const db = () => database.activeWorkspaceDatabase();
test.after(() => removeTempDatabase(databasePath));

const PEOPLE = 40;
const VOUCHERS = 60;
function tables() {
  const tafsili = [{ KolCode: 10, MoeenCode: 3, Code: 1, CName: 'بانک ملت 1111' }];
  for (let index = 1; index <= PEOPLE; index += 1) tafsili.push({ KolCode: 12, MoeenCode: 2, Code: 100 + index, CName: `مشتری آزمایشی ${index}` });
  const documents = [];
  let id = 1;
  for (let sanad = 1; sanad <= VOUCHERS; sanad += 1) {
    const month = String(1 + (sanad % 6)).padStart(2, '0');
    const date = `1403/${month}/10`;
    const person = 101 + (sanad % PEOPLE);
    documents.push({ ID: id++, Sanad_Num: sanad, SanadDate: date, KolCode: 12, MoeenCode: 2, TafsiliCode: person, Comment: 'فروش', Bed: 1_000_000 * sanad, Bes: 0, SanadComment: null });
    documents.push({ ID: id++, Sanad_Num: sanad, SanadDate: date, KolCode: 32, MoeenCode: 1, TafsiliCode: 0, Comment: 'فروش', Bed: 0, Bes: 1_000_000 * sanad, SanadComment: null });
  }
  return {
    tbl_ACCGroup: [{ Code: 11, CName: 'دارايي هاي جاري' }, { Code: 31, CName: 'حقوق صاحبان سهام' }],
    tbl_Kol: [{ Code: 10, CName: 'موجودي نقد و بانک', GroupCode: 11, iType: 0 }, { Code: 12, CName: 'حسابهاي دريافتني', GroupCode: 11, iType: 0 }, { Code: 32, CName: 'سرمايه', GroupCode: 31, iType: 0 }],
    tbl_Moeen: [{ KolCode: 10, Code: 3, CName: 'بانک ها' }, { KolCode: 12, Code: 2, CName: 'مشتریان' }, { KolCode: 32, Code: 1, CName: 'سرمايه' }],
    tbl_Tafsili: tafsili,
    tbl_Document: documents,
    tbl_AccSetting: [{ ID: 2, Cash_K: 0, Cash_M: 0, Cash_T: 0, Sell_K: 0, Sell_M: 0, Sell_T: 0, Wage_K: 0, Wage_M: 0, Wage_T: 0, Asset_K: 0, Asset_M: 0, Asset_T: 0 }],
    tbl_VATSetting: [{ ID: 6, VATSale_K: 0, VATSale_M: 0, VATSale_T: 0, VATBuy_K: 0, VATBuy_M: 0, VATBuy_T: 0 }],
  };
}

/** هر نوشتنی که ردیفی را عوض کرد و تراکنشی باز نبود، با متن دستورش شمرده می‌شود. */
function watchAutocommitWrites(connection) {
  const outside = new Map();
  let open = false;
  const exec = connection.exec;
  const prepare = connection.prepare;
  connection.exec = function watchedExec(sql) {
    const result = exec.call(this, sql);
    const statement = String(sql).trim().toUpperCase();
    if (/^BEGIN\b/.test(statement)) open = true;
    if (/^(COMMIT|END|ROLLBACK)\b/.test(statement)) open = false;
    return result;
  };
  connection.prepare = function watchedPrepare(sql) {
    const statement = prepare.call(this, sql);
    const run = statement.run;
    const key = String(sql).replace(/\s+/g, ' ').trim().slice(0, 60);
    statement.run = function watchedRun(...values) {
      const result = run.apply(this, values);
      if (!open && result.changes > 0) outside.set(key, (outside.get(key) || 0) + 1);
      return result;
    };
    return statement;
  };
  return {
    outside,
    stop() { connection.exec = exec; connection.prepare = prepare; },
  };
}

test('ورود و فاز ب: جز گزارش ورود، هیچ نوشتنی بیرون از تراکنش نیست', () => {
  const workspace = database.createWorkspace(owner.id, { name: 'ورود تراکنشی', profileType: 'business' });
  inWorkspace(workspace, () => {
    const watch = watchAutocommitWrites(db());
    try {
      const result = commitParsianBackup(db(), buildParsianBackup(tables()), 'tx.bak', { createdBy: owner.id, amountUnit: 'rial' });
      assert.equal(result.journals.entries, VOUCHERS);
      assert.equal(result.analytics, PEOPLE + 1);
      completeParsianImport(db(), { createdBy: owner.id });
    } finally { watch.stop(); }
    const writes = Object.fromEntries(watch.outside);
    const logOnly = Object.keys(writes).every((sql) => sql.startsWith('INSERT INTO parsian_import_log'));
    assert.ok(logOnly, `نوشتن بیرون از تراکنش: ${JSON.stringify(writes)}`);
    // نتیجه همان است که بود: هر سند نشان منشأ دارد و هر تفصیلی یک بار ساخته شده.
    assert.equal(db().prepare('SELECT count(*) n FROM parsian_imported_entries').get().n, VOUCHERS);
    assert.equal(db().prepare("SELECT count(*) n FROM analytic_accounts WHERE source_kind IN ('parsian-tafsili','contact')").get().n, PEOPLE + 1);
  });
});

test('دورهٔ بسته هنوز کل ورود را رد می‌کند، با سنجش یک‌بارهٔ هر دوره', () => {
  const workspace = database.createWorkspace(owner.id, { name: 'ورود دورهٔ بسته', profileType: 'business' });
  inWorkspace(workspace, () => {
    // ۱۴۰۳/۰۴ در میانهٔ سندهاست (سندهای ۳، ۹، ۱۵، …)، نه در اولین سند.
    lockAccountingPeriod(db(), '1403-04', owner.id);
    assert.throws(
      () => commitParsianBackup(db(), buildParsianBackup(tables()), 'tx.bak', { createdBy: owner.id, amountUnit: 'rial' }),
      (error) => error.code === 'ACCOUNTING_PERIOD_LOCKED' && /بسته شده/.test(error.message),
    );
    assert.equal(db().prepare('SELECT count(*) n FROM journal_entries').get().n, 0, 'هیچ سندی نماند');
  });
});

test('ثبت انبوه سند: دورهٔ بسته در هر جای فهرست، با شمارهٔ همان سند رد می‌شود', () => {
  const workspace = database.createWorkspace(owner.id, { name: 'ثبت انبوه', profileType: 'business' });
  inWorkspace(workspace, () => {
    lockAccountingPeriod(db(), '1403-05', owner.id);
    const first = db().prepare("SELECT id FROM ledger_accounts WHERE code='3000'").get().id;
    const second = 'ledger-test-bank';
    db().prepare("INSERT INTO ledger_accounts (id,code,name,type,normal_side) VALUES (?,'1199','بانک آزمون','asset','debit')").run(second);
    const doc = (occurredAt) => ({ occurredAt, memo: 'آزمون', lines: [{ accountId: first, debit: 1000, credit: 0 }, { accountId: second, debit: 0, credit: 1000 }] });
    // دو سند در ۱۴۰۳/۰۴ (باز) و سومی در ۱۴۰۳/۰۵ (بسته): همان دورهٔ باز تکراری کش می‌شود، بسته نه.
    const open = '2024-07-10T08:00:00Z';
    const locked = '2024-08-10T08:00:00Z';
    assert.throws(
      () => createJournalBatch(db(), [doc(open), doc(open), doc(locked)], { createdBy: owner.id }),
      (error) => error.code === 'JOURNAL_BATCH_INVALID' && error.details.errors.length === 1 && error.details.errors[0].position === 3,
    );
    assert.equal(createJournalBatch(db(), [doc(open), doc(open)], { createdBy: owner.id }).created, 2);
  });
});
