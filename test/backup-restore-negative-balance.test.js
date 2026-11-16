// بازیابی پشتیبان عملیات پولی نیست: ماندهٔ منفیِ خودِ پشتیبان جلوی بازیابی را نمی‌گیرد.
//
// تمرین بازیابی (۲۵ آبان ۱۴۰۵، scripts/backup-drill.mjs) روی یک بکاپ واقعی: دفتری که دو
// بانک منفی داشت در دفتر تازه بازیابی نشد و ۴۰۹ `NEGATIVE_BALANCE` گرفت، چون نگهبان
// موجودی (`balanceGuard.js`) مانده را پیش و پس از تراکنش بازیابی می‌سنجید. آزمون قبلی
// (`backup.test.js`) با تأیید حسابدار اجرا می‌شد و این را نمی‌دید.
//
// خانواده:
//   - منشأ ماندهٔ منفی: تراکنش با تأیید حسابدار، حساب با «اجازهٔ منفی»، سند بی‌تراکنش
//     (اسناد بکاپ پارسیان).
//   - مقصد: دفتر تازه (مانده از صفر)، همان دفتر پس از این‌که مانده بالاتر رفته.
//   - دفتر بازیابی‌شده همان پشتیبان است: ردیف تأیید تازه نوشته نمی‌شود.
// منفی‌ها: نگهبان پس از بازیابی برای ثبت بعدی زنده است؛ بازیابی شکست‌خورده هم نگهبان را
// برای ثبت بعدی خاموش نمی‌گذارد.
// دادهٔ آزمون ساختگی است.

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildParsianBackup } from './helpers/parsianBakFixture.js';
import { tempDatabase, removeTempDatabase } from './helpers/tempPath.js';

const databasePath = tempDatabase('restore-negative');
process.env.DATABASE_PATH = databasePath;
process.env.ADMIN_USERNAME = 'restore-owner';
process.env.ADMIN_PASSWORD = 'x-strong-password-1234';

const database = await import(`../server/db.js?restore-negative=${process.pid}`);
const { balanceSnapshot } = await import('../server/balanceGuard.js');
const { commitParsianBackup } = await import(`../server/parsianImport.js?restore-negative=${process.pid}`);
const { completeParsianImport } = await import(`../server/parsianPhaseB.js?restore-negative=${process.pid}`);
database.ensureAdmin();
const owner = database.authenticateUser('restore-owner', 'x-strong-password-1234');
const workspace = (name) => database.createWorkspace(owner.id, { name, profileType: 'business' });
// بی تأیید: همان حالتی که درخواست بازیابی دارد.
const plain = (target, callback) => database.runInWorkspace(target.id, { role: 'owner', userId: owner.id }, callback);
const approved = (target, callback) => database.runInWorkspace(target.id, { role: 'owner', userId: owner.id, overdraftApproval: { reason: 'اضافه‌برداشت با قرارداد بانک', role: 'owner', userId: owner.id } }, callback);
const db = () => database.activeWorkspaceDatabase();
const balanceOf = (name) => [...balanceSnapshot(db()).values()].find((row) => row.name === name)?.balance;
const approvals = () => db().prepare('SELECT COUNT(*) AS n FROM overdraft_approvals').get().n;
const spend = (accountId, amount, text) => database.insertTransactions({ transcript: text, transactions: [{ amount, type: 'expense', category: 'هزینه', rawText: text, accountId }] });
test.after(() => removeTempDatabase(databasePath));

const source = workspace('دفتر مبدأ');
let snapshot;
let bankId;
let overdraftId;

test('دفتر مبدأ: بانک با تأیید حسابدار منفی است و حساب دیگری اجازهٔ منفی دارد', () => approved(source, () => {
  bankId = database.saveAccount({ name: 'جاری آزمون', kind: 'bank' }).id;
  overdraftId = database.saveAccount({ name: 'اعتباری آزمون', kind: 'bank', allowNegative: true }).id;
  spend(bankId, 500_000, 'اجارهٔ دفتر از جاری');
  spend(overdraftId, 300_000, 'خرید از حساب اعتباری');
  assert.equal(balanceOf('جاری آزمون'), -500_000);
  assert.equal(balanceOf('اعتباری آزمون'), -300_000);
  assert.equal(approvals(), 1, 'فقط حساب بی‌اجازه تأیید می‌خواهد');
  snapshot = database.financialBackupSnapshot(source);
}));

test('بازیابی در دفتر تازه، بی تأیید: مانده‌های منفی همان پشتیبان و بی ردیف تأیید تازه', () => plain(workspace('دفتر تازه'), () => {
  database.restoreFinancialSnapshot(snapshot);
  assert.equal(balanceOf('جاری آزمون'), -500_000);
  assert.equal(balanceOf('اعتباری آزمون'), -300_000);
  assert.equal(approvals(), 1, 'تأییدهای پشتیبان می‌آیند؛ بازیابی تأیید تازه نمی‌سازد');
}));

test('بازیابی روی همان دفتر پس از بالا رفتن مانده، بی تأیید', () => plain(source, () => {
  database.insertTransactions({ transcript: 'واریز مشتری', transactions: [{ amount: 2_000_000, type: 'income', category: 'فروش', rawText: 'واریز مشتری به جاری', accountId: bankId }] });
  assert.equal(balanceOf('جاری آزمون'), 1_500_000);
  database.restoreFinancialSnapshot(snapshot);
  assert.equal(balanceOf('جاری آزمون'), -500_000);
  assert.equal(approvals(), 1);
}));

test('منفی: پس از بازیابی، ثبت بعدی که بانک را منفی‌تر می‌کند هنوز تأیید می‌خواهد', () => plain(source, () => {
  assert.throws(() => spend(bankId, 100_000, 'قبض برق از جاری'), (error) => error.code === 'NEGATIVE_BALANCE');
  assert.equal(balanceOf('جاری آزمون'), -500_000);
}));

test('منفی: بازیابی شکست‌خورده دفتر را دست نمی‌زند و نگهبان را برای ثبت بعدی خاموش نمی‌گذارد', () => plain(source, () => {
  const broken = structuredClone(snapshot);
  broken.tables.accounts = broken.tables.accounts.filter((row) => row.id !== 'cash');
  assert.throws(() => database.restoreFinancialSnapshot(broken));
  assert.equal(balanceOf('جاری آزمون'), -500_000);
  assert.throws(() => spend(bankId, 100_000, 'قبض گاز از جاری'), (error) => error.code === 'NEGATIVE_BALANCE');
}));

test('سند بی‌تراکنش: بانک منفی از اسناد بکاپ پارسیان در دفتر تازه بازیابی می‌شود', () => {
  const tables = {
    tbl_ACCGroup: [{ Code: 11, CName: 'دارايي هاي جاري' }, { Code: 31, CName: 'حقوق صاحبان سهام' }],
    tbl_Kol: [{ Code: 10, CName: 'موجودي نقد و بانک', GroupCode: 11, iType: 0 }, { Code: 32, CName: 'سرمايه', GroupCode: 31, iType: 0 }],
    tbl_Moeen: [{ KolCode: 10, Code: 3, CName: 'بانک ها' }, { KolCode: 32, Code: 1, CName: 'سرمايه' }],
    tbl_Tafsili: [{ KolCode: 10, MoeenCode: 3, Code: 1, CName: 'بانک ملت 1111' }],
    // برداشت بیش از موجودی: ماندهٔ بانک در خود پارسیان بستانکار (منفی) است.
    tbl_Document: [
      { ID: 1, Sanad_Num: 1, SanadDate: '1403/01/05', KolCode: 32, MoeenCode: 1, TafsiliCode: 0, Comment: 'برداشت', Bed: 70_000_000, Bes: 0, SanadComment: null },
      { ID: 2, Sanad_Num: 1, SanadDate: '1403/01/05', KolCode: 10, MoeenCode: 3, TafsiliCode: 1, Comment: 'برداشت', Bed: 0, Bes: 70_000_000, SanadComment: null },
    ],
    tbl_AccSetting: [{ ID: 2, Cash_K: 0, Cash_M: 0, Cash_T: 0, Sell_K: 0, Sell_M: 0, Sell_T: 0, Wage_K: 0, Wage_M: 0, Wage_T: 0, Asset_K: 0, Asset_M: 0, Asset_T: 0 }],
    tbl_VATSetting: [{ ID: 6, VATSale_K: 0, VATSale_M: 0, VATSale_T: 0, VATBuy_K: 0, VATBuy_M: 0, VATBuy_T: 0 }],
  };
  let parsianSnapshot;
  let negative;
  plain(workspace('دفتر پارسیان'), () => {
    commitParsianBackup(db(), buildParsianBackup(tables), 'negative.bak', { createdBy: owner.id, amountUnit: 'toman' });
    completeParsianImport(db(), { createdBy: owner.id });
    negative = [...balanceSnapshot(db()).values()].find((row) => row.balance < 0);
    assert.ok(negative, 'بانک واردشده باید ماندهٔ منفی داشته باشد');
    parsianSnapshot = database.financialBackupSnapshot();
  });
  plain(workspace('دفتر پارسیان تازه'), () => {
    database.restoreFinancialSnapshot(parsianSnapshot);
    assert.equal(balanceOf(negative.name), negative.balance);
    assert.equal(approvals(), parsianSnapshot.tables.overdraft_approvals.length);
  });
});
