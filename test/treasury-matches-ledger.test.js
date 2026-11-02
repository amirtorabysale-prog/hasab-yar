// ماندهٔ بانک در «دریافت و پرداخت» = ماندهٔ همان بانک در دفتر کل.
//
// آزمون ۱۱ آبان ۱۴۰۵ روی سایت: وصول چک ۲۵۰ میلیونی در دفتر کل به بانک ملت نشست،
// ولی ماندهٔ همان بانک در فهرست حساب‌ها تکان نخورد؛ چون وصول چک ردیف تراکنش ندارد
// و در فهرست «سندهای فقط-دفترکل» هم نبود.
//
// خانواده: هر مسیری که پول بانک یا صندوق را بی‌ردیف تراکنش جابه‌جا می‌کند —
// وصول چک دریافتی، پاس چک پرداختی، پرداخت حقوق، پرداخت بیمه و مالیات حقوق،
// پرداخت ارزش افزوده. منفی‌ها: ثبت چک (پولی جابه‌جا نشده)، برگشت چک، و مسیرهایی
// که ردیف تراکنش دارند (هزینهٔ گفتاری، دریافت فاکتور، انتقال) که نباید دو بار شمرده شوند.

import test from 'node:test';
import assert from 'node:assert/strict';
import { tempDatabase, removeTempDatabase } from './helpers/tempPath.js';

const databasePath = tempDatabase('treasury-ledger');
process.env.DATABASE_PATH = databasePath;
process.env.ADMIN_USERNAME = 'treasury-owner';
process.env.ADMIN_PASSWORD = 'x-strong-password-1234';

const database = await import(`../server/db.js?treasury=${process.pid}`);
const sheet = await import(`../server/spreadsheet.js?treasury=${process.pid}`);
database.ensureAdmin();
const owner = database.authenticateUser('treasury-owner', 'x-strong-password-1234');
const workspace = database.createWorkspace(owner.id, { name: 'شرکت خزانه', profileType: 'business' });
const inWorkspace = (callback) => database.runInWorkspace(workspace.id, { role: 'owner', userId: owner.id }, callback);
test.after(() => removeTempDatabase(databasePath));

let bank;
const db = () => database.activeWorkspaceDatabase();
const listed = () => database.listAccounts().find((item) => item.id === bank.id).balance;
const ledger = () => db().prepare(`SELECT COALESCE(SUM(l.debit-l.credit),0) AS net FROM journal_lines l
  JOIN ledger_accounts a ON a.id=l.account_id WHERE a.source_kind='operational-account' AND a.source_key=?`).get(bank.id).net
  + db().prepare('SELECT opening_balance AS opening FROM accounts WHERE id=?').get(bank.id).opening
  // ماندهٔ اول دوره هم سند افتتاحیه دارد؛ یک بار شمرده می‌شود.
  - db().prepare(`SELECT COALESCE(SUM(l.debit-l.credit),0) AS net FROM journal_lines l JOIN journal_entries j ON j.id=l.entry_id
    JOIN ledger_accounts a ON a.id=l.account_id WHERE a.source_kind='operational-account' AND a.source_key=? AND j.source_type='opening_balance'`).get(bank.id).net;

/** هر قدم، فهرست و دفتر کل باید یک عدد بگویند؛ و تغییر فهرست همان چیزی باشد که انتظار داریم. */
function step(label, expectedChange, action) {
  const before = listed();
  action();
  assert.equal(listed(), ledger(), `${label}: ماندهٔ فهرست با دفتر کل یکی نیست`);
  assert.equal(listed() - before, expectedChange, `${label}: تغییر مانده`);
}

test('خانوادهٔ پرداخت و دریافت بی‌ردیف تراکنش، ماندهٔ بانک را تکان می‌دهد', () => {
  inWorkspace(() => {
    bank = database.saveAccount({ name: 'بانک ملت جاری', kind: 'bank', openingBalance: 500_000_000 });
    const customer = database.saveContact({ name: 'شرکت نمونه آلفا', kind: 'customer' });
    const supplier = database.saveContact({ name: 'شرکت نمونه بتا', kind: 'vendor' });
    assert.equal(listed(), ledger());

    // منفی‌ها: مسیرهایی که ردیف تراکنش دارند، یک بار شمرده می‌شوند.
    step('هزینهٔ گفتاری از بانک', -2_000_000, () => database.insertTransactions({
      transcript: 'قبض برق', transactions: [{ amount: 2_000_000, type: 'expense', category: 'قبوض', rawText: 'قبض برق', accountId: bank.id }],
    }));

    // چک دریافتی بابت طلب: ثبتش پولی جابه‌جا نمی‌کند، وصولش می‌کند.
    const received = database.recordCheque({ direction: 'receivable', against: 'receivable', amount: 40_000_000, contactId: customer.id, note: 'چک بابت بدهی قبلی' });
    assert.equal(listed(), ledger());
    step('وصول چک دریافتی', 40_000_000, () => database.clearCheque(received.id, { accountId: bank.id }));

    // چک پرداختی: پاسش از بانک کم می‌کند.
    const issued = database.recordCheque({ direction: 'payable', against: 'receivable', amount: 15_000_000, contactId: supplier.id, note: 'چک بابت بدهی قبلی' });
    step('پاس چک پرداختی', -15_000_000, () => database.clearCheque(issued.id, { accountId: bank.id }));

    // چکی که برگشت خورد، پولی به بانک نیاورده.
    const bounced = database.recordCheque({ direction: 'receivable', against: 'receivable', amount: 9_000_000, contactId: customer.id, note: 'چک بابت بدهی قبلی' });
    step('برگشت چک', 0, () => database.bounceCheque(bounced.id, {}));

    // حقوق: خالص به پرسنل، بعد بیمه و مالیات به سازمان‌ها.
    const run = database.importPayrollFile(sheet.buildWorkbook([{ name: 'حقوق', rows: [
      ['نام پرسنل', 'حقوق ناخالص', 'بیمه سهم کارمند', 'بیمه سهم کارفرما', 'مالیات', 'خالص پرداختی'],
      ['رضا نمونه', 30_000_000, 2_100_000, 6_900_000, 600_000, 27_300_000],
    ] }]), 'payroll.xlsx', { period: '۱۴۰۴/۰۶' });
    step('پرداخت خالص حقوق', -27_300_000, () => database.payPayrollSalaries(run.id, { accountId: bank.id }));
    step('پرداخت بیمه', -9_000_000, () => database.payPayrollLiability(run.id, 'insurance', { accountId: bank.id }));
    step('پرداخت مالیات حقوق', -600_000, () => database.payPayrollLiability(run.id, 'tax', { accountId: bank.id }));

    // ارزش افزوده: فروش با مالیات، دریافت پولش، بعد پرداخت مالیات به سازمان.
    const rate = database.saveTaxRate({ name: 'ارزش افزوده ۱۰٪', rate: 10, treatment: 'taxable' });
    const sale = database.createInvoice({ documentType: 'sales', contactId: customer.id, items: [{ title: 'خدمات', quantity: 1, unitPrice: 50_000_000, taxRateId: rate.id }], issueNow: true });
    step('دریافت فاکتور', 55_000_000, () => database.recordInvoicePayment(sale.id, { amount: 55_000_000, accountId: bank.id }));
    step('پرداخت ارزش افزوده', -5_000_000, () => database.settleVatPeriod({ accountId: bank.id }));
  });
});
