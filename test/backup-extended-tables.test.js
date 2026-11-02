// پشتیبان کامل یعنی کامل: بایگانی پارسیان، تاریخچهٔ چک، پرسنل و فهرست ضدتکرار.
//
// آزمون ۱۱ آبان ۱۴۰۵: پشتیبانِ دفتری که از بکاپ پارسیان پر شده بود، این‌ها را
// نداشت: بایگانی فاکتور، مؤدیان، تاریخچهٔ چک، پرسنل، تولید، بستن سال، و فهرستی که
// جلوی ورود دوبارهٔ همان بکاپ را می‌گیرد. بازیابی، دفتر را بی‌این‌ها برمی‌گرداند.
//
// خانواده: دفتر واردشده از پارسیان (فهرست ضدتکرار، تفصیلی بانک‌ها)، تاریخچهٔ چک،
// پرسنل. منفی‌ها: پشتیبان قدیمیِ بی‌این جدول‌ها هنوز بازیابی می‌شود و جدول‌های
// کهنهٔ دفتر مقصد را خالی می‌کند؛ ساختار دست‌کاری‌شده رد می‌شود.
// دادهٔ آزمون ساختگی است.

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildParsianBackup } from './helpers/parsianBakFixture.js';
import { tempDatabase, removeTempDatabase } from './helpers/tempPath.js';

const databasePath = tempDatabase('backup-extended');
process.env.DATABASE_PATH = databasePath;
process.env.ADMIN_USERNAME = 'extended-owner';
process.env.ADMIN_PASSWORD = 'x-strong-password-1234';

const database = await import(`../server/db.js?backup-extended=${process.pid}`);
const backup = await import(`../server/backup.js?backup-extended=${process.pid}`);
const { EXTENDED_BACKUP_TABLES } = await import(`../server/db/backup.js?backup-extended=${process.pid}`);
const { commitParsianBackup } = await import(`../server/parsianImport.js?backup-extended=${process.pid}`);
const { completeParsianImport } = await import(`../server/parsianPhaseB.js?backup-extended=${process.pid}`);
database.ensureAdmin();
const owner = database.authenticateUser('extended-owner', 'x-strong-password-1234');
const source = database.createWorkspace(owner.id, { name: 'دفتر مبدأ', profileType: 'business' });
const target = database.createWorkspace(owner.id, { name: 'دفتر مقصد', profileType: 'business' });
const inWorkspace = (workspace, callback) => database.runInWorkspace(workspace.id, { role: 'owner', userId: owner.id }, callback);
const db = () => database.activeWorkspaceDatabase();
const exists = (table) => Boolean(db().prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table));
const count = (table) => (exists(table) ? db().prepare(`SELECT count(*) n FROM ${table}`).get().n : 0);
test.after(() => removeTempDatabase(databasePath));

const TABLES = {
  tbl_ACCGroup: [{ Code: 11, CName: 'دارايي هاي جاري' }, { Code: 31, CName: 'حقوق صاحبان سهام' }],
  tbl_Kol: [{ Code: 10, CName: 'موجودي نقد و بانک', GroupCode: 11, iType: 0 }, { Code: 12, CName: 'حسابهاي دريافتني', GroupCode: 11, iType: 0 }, { Code: 32, CName: 'سرمايه', GroupCode: 31, iType: 0 }],
  tbl_Moeen: [{ KolCode: 10, Code: 3, CName: 'بانک ها' }, { KolCode: 12, Code: 2, CName: 'مشتریان' }, { KolCode: 32, Code: 1, CName: 'سرمايه' }],
  tbl_Tafsili: [{ KolCode: 10, MoeenCode: 3, Code: 1, CName: 'بانک ملت 1111' }, { KolCode: 10, MoeenCode: 3, Code: 2, CName: 'بانک آینده 2222' }, { KolCode: 12, MoeenCode: 2, Code: 7, CName: 'شرکت نمونه بتا' }],
  tbl_Document: [
    { ID: 1, Sanad_Num: 1, SanadDate: '1403/01/05', KolCode: 10, MoeenCode: 3, TafsiliCode: 1, Comment: 'آورده', Bed: 900_000_000, Bes: 0, SanadComment: null },
    { ID: 2, Sanad_Num: 1, SanadDate: '1403/01/05', KolCode: 10, MoeenCode: 3, TafsiliCode: 2, Comment: 'آورده', Bed: 100_000_000, Bes: 0, SanadComment: null },
    { ID: 3, Sanad_Num: 1, SanadDate: '1403/01/05', KolCode: 32, MoeenCode: 1, TafsiliCode: 0, Comment: 'آورده', Bed: 0, Bes: 1_000_000_000, SanadComment: null },
    { ID: 4, Sanad_Num: 2, SanadDate: '1403/02/05', KolCode: 12, MoeenCode: 2, TafsiliCode: 7, Comment: 'فروش', Bed: 50_000_000, Bes: 0, SanadComment: null },
    { ID: 5, Sanad_Num: 2, SanadDate: '1403/02/05', KolCode: 32, MoeenCode: 1, TafsiliCode: 0, Comment: 'فروش', Bed: 0, Bes: 50_000_000, SanadComment: null },
  ],
  tbl_AccSetting: [{ ID: 2, Cash_K: 0, Cash_M: 0, Cash_T: 0, Sell_K: 0, Sell_M: 0, Sell_T: 0, Wage_K: 0, Wage_M: 0, Wage_T: 0, Asset_K: 0, Asset_M: 0, Asset_T: 0 }],
  tbl_VATSetting: [{ ID: 6, VATSale_K: 0, VATSale_M: 0, VATSale_T: 0, VATBuy_K: 0, VATBuy_M: 0, VATBuy_T: 0 }],
};

let snapshot;
let expected;

test('دفتر مبدأ: بکاپ پارسیان، چک با تاریخچه و پرسنل', () => inWorkspace(source, () => {
  commitParsianBackup(db(), buildParsianBackup(TABLES), 'extended.bak', { createdBy: owner.id, amountUnit: 'toman' });
  completeParsianImport(db(), { createdBy: owner.id });
  const customer = db().prepare("SELECT id FROM contacts WHERE name LIKE '%نمونه بتا%'").get();
  const cheque = database.recordCheque({ direction: 'receivable', against: 'receivable', amount: 20_000_000, contactId: customer.id, note: 'چک بابت بدهی قبلی' });
  database.clearCheque(cheque.id, { accountId: db().prepare("SELECT id FROM accounts WHERE name LIKE '%ملت%'").get().id });
  database.saveEmployee({ name: 'رضا نمونه' });

  expected = Object.fromEntries(EXTENDED_BACKUP_TABLES.map((table) => [table, count(table)]));
  for (const table of ['parsian_import_log', 'parsian_imported_entries', 'parsian_money_units', 'cheque_events', 'employees']) {
    assert.ok(expected[table] > 0, `${table} در دفتر مبدأ باید داده داشته باشد`);
  }
  snapshot = backup.openEncryptedBackup(backup.createPortableBackup(source, 'extended-passphrase-1234'), 'extended-passphrase-1234');
}));

test('بازیابی در دفتری که این جدول‌ها را هنوز ندارد، همه را با همان تعداد می‌آورد', () => inWorkspace(target, () => {
  assert.equal(exists('parsian_money_units'), false, 'دفتر مقصد هنوز بکاپ پارسیان ندیده');
  database.restoreFinancialSnapshot(snapshot);
  for (const table of EXTENDED_BACKUP_TABLES) assert.equal(count(table), expected[table], `${table}`);
  // پیوند بانک و تفصیلی پارسیان کار می‌کند: ثبت تازه روی ملت، تفصیلی ۱ را می‌برد.
  const mellat = db().prepare("SELECT id FROM accounts WHERE name LIKE '%ملت%'").get().id;
  database.insertTransactions({ transcript: 'کارمزد', transactions: [{ amount: 12_000, type: 'expense', category: 'کارمزد بانکی', rawText: 'کارمزد', accountId: mellat }] });
  const taf = db().prepare(`SELECT a.external_code AS code FROM journal_lines l JOIN journal_entries e ON e.id=l.entry_id
    JOIN ledger_accounts la ON la.id=l.account_id JOIN analytic_accounts a ON a.id=l.analytic_id
    WHERE e.source_type='transaction' AND la.source_kind='operational-account'`).get();
  assert.equal(taf?.code, '1');
  // ورود دوبارهٔ همان بکاپ هنوز تکراری شناخته می‌شود.
  assert.throws(() => commitParsianBackup(db(), buildParsianBackup(TABLES), 'extended.bak', { createdBy: owner.id, amountUnit: 'toman' }));
}));

test('منفی: پشتیبان قدیمیِ بی‌جدول‌های گسترده، جدول‌های کهنهٔ مقصد را خالی می‌کند', () => inWorkspace(target, () => {
  const old = structuredClone(snapshot);
  for (const table of EXTENDED_BACKUP_TABLES) delete old.tables[table];
  delete old.schemas;
  database.restoreFinancialSnapshot(old);
  for (const table of EXTENDED_BACKUP_TABLES) assert.equal(count(table), 0, `${table} نباید به سندهای پاک‌شده اشاره کند`);
}));

test('منفی: ساختار دست‌کاری‌شده در پشتیبان اجرا نمی‌شود', () => {
  const workspace = database.createWorkspace(owner.id, { name: 'دفتر سوم', profileType: 'business' });
  inWorkspace(workspace, () => {
    const crafted = structuredClone(snapshot);
    crafted.schemas.parsian_money_units = 'CREATE TABLE parsian_money_units (x TEXT); DROP TABLE contacts';
    assert.throws(() => database.restoreFinancialSnapshot(crafted), /ساختار جدول parsian_money_units/);
    assert.ok(exists('contacts'));
  });
});
