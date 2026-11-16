// فهرست اشخاص و کارت حساب یک عدد می‌گویند، حتی وقتی فهرست همه را گروهی حساب می‌کند.
//
// `listContacts` برای هر شخص کل کارتش را می‌ساخت؛ با ۵۲۹ شخص بکاپ پارسیان، `/api/contacts`،
// `/api/bootstrap` و نمای کلی هر کدام ۴۰۰ تا ۵۰۰ میلی‌ثانیه سرور را نگه می‌داشتند. حالا
// `counterpartyBalancesForAll` همه را با چند پرس‌وجو حساب می‌کند. این آزمون نگهبان قاعدهٔ
// «یک عدد» است: برای هر شخص، ماندهٔ گروهی = ماندهٔ کارت (`counterpartyBalance`) و «بی‌سند»
// گروهی = `ledgerSideBalances`.
//
// خانواده (منبع‌های ماندهٔ یک شخص): تعهد طلب و بدهی با تسویهٔ جزئی، فاکتور فروش و خرید با
// پرداخت جزئی، دریافت و پرداخت مستقیم به نام شخص، تراکنش حذف‌شده، بدهی پرداخت‌شده از جیب
// شریک (جاری شریک)، ماندهٔ دفتر کل بی‌سند (ورود پارسیان با حساب به نام شخص)، دو شخص هم‌نام
// کوتاه و شخص بی‌گردش. منفی: شخص بی‌هیچ حسابی صفر است، نه خطا.
// پرداخت از جیب شریک فقط برای بدهی بی‌سند مجاز است، پس در دفتر پارسیان آزموده می‌شود.
// دادهٔ آزمون ساختگی است.

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildParsianBackup } from './helpers/parsianBakFixture.js';
import { tempDatabase, removeTempDatabase } from './helpers/tempPath.js';

const databasePath = tempDatabase('contact-balances-batch');
process.env.DATABASE_PATH = databasePath;
process.env.ADMIN_USERNAME = 'batch-owner';
process.env.ADMIN_PASSWORD = 'batch-strong-password-5521';

const tag = `contact-balances-batch=${process.pid}`;
const database = await import(`../server/db.js?${tag}`);
const card = await import(`../server/db/counterpartyCard.js?${tag}`);
const { commitParsianBackup } = await import(`../server/parsianImport.js?${tag}`);
const { completeParsianImport } = await import(`../server/parsianPhaseB.js?${tag}`);
database.ensureAdmin();
const owner = database.authenticateUser('batch-owner', 'batch-strong-password-5521');
const inWorkspace = (workspace, callback) => database.runInWorkspace(workspace.id, { role: 'owner', userId: owner.id }, callback);
test.after(() => removeTempDatabase(databasePath));

function assertSameAsCard() {
  const listed = database.listContacts();
  assert.ok(listed.length > 0);
  const mismatches = [];
  for (const item of listed) {
    const balance = card.counterpartyBalance(item.id);
    const side = card.ledgerSideBalances(item.id);
    const got = { balance: item.balance, uncoveredPayable: item.uncoveredPayable, uncoveredReceivable: item.uncoveredReceivable };
    const want = { balance, uncoveredPayable: side.uncoveredPayable, uncoveredReceivable: side.uncoveredReceivable };
    if (JSON.stringify(got) !== JSON.stringify(want)) mismatches.push({ name: item.name, got, want });
  }
  assert.deepEqual(mismatches, [], 'فهرست و کارت باید برای هر شخص یک عدد بگویند');
  return listed;
}

test('دفتر روزمره: تعهد، فاکتور، ثبت مستقیم، حذف و پول شریک — فهرست همان کارت است', () => {
  const workspace = database.createWorkspace(owner.id, { name: 'دفتر روزمره', profileType: 'business' });
  inWorkspace(workspace, () => {
    database.installChartTemplate();
    const arad = database.saveContact({ name: 'شرکت آراد گستر', kind: 'customer' });
    const pars = database.saveContact({ name: 'پارس پلیمر', kind: 'vendor' });
    const reza = database.saveContact({ name: 'رضا', kind: 'person' });
    const quiet = database.saveContact({ name: 'شخص بی‌گردش', kind: 'person' });

    const sale = database.saveObligation({ title: 'فروش گرانول', amount: 10_000_000, direction: 'receivable', contactId: arad.id });
    database.settleObligation(sale.id, { amount: 3_000_000 });
    database.saveObligation({ title: 'خرید مستربچ', amount: 4_000_000, direction: 'payable', contactId: pars.id });

    const invoice = database.createInvoice({ documentType: 'sales', contactId: arad.id, customerName: arad.name, issueNow: true, items: [{ title: 'خدمات', quantity: 1, unitPrice: 6_000_000 }] });
    database.recordInvoicePayment(invoice.id || invoice.item?.id, { amount: 1_000_000 });
    database.createInvoice({ documentType: 'purchase', contactId: pars.id, customerName: pars.name, issueNow: true, items: [{ title: 'مواد', quantity: 2, unitPrice: 1_500_000 }] });

    database.insertTransactions({ transcript: 'ثبت‌های مستقیم', transactions: [
      { amount: 700_000, type: 'expense', category: 'هزینه', rawText: 'به رضا هفتصد دادیم', contactId: reza.id, occurredAt: '2026-10-20T08:00:00.000Z' },
      { amount: 250_000, type: 'income', category: 'فروش', rawText: 'رضا دویست و پنجاه داد', contactId: reza.id, occurredAt: '2026-10-21T08:00:00.000Z' },
      { amount: 900_000, type: 'expense', category: 'هزینه', rawText: 'به رضا نهصد دادیم', contactId: reza.id, occurredAt: '2026-10-22T08:00:00.000Z' },
    ] });
    const deleted = database.activeWorkspaceDatabase().prepare("SELECT id FROM transactions WHERE amount=900000 AND contact_id=?").get(reza.id);
    assert.ok(deleted, 'ثبت نهصدهزاری ساخته شد');
    database.deleteTransaction(deleted.id);
    assert.equal(database.activeWorkspaceDatabase().prepare('SELECT status FROM transactions WHERE id=?').get(deleted.id).status, 'deleted');

    const listed = assertSameAsCard();
    assert.equal(listed.find((item) => item.id === quiet.id).balance, 0, 'شخص بی‌گردش صفر است');
    assert.notEqual(listed.find((item) => item.id === arad.id).balance, 0);
    // ۷۰۰ هزار به او دادیم، ۲۵۰ هزار داد؛ ۹۰۰ هزارِ حذف‌شده نیست. پیش از ۲۵ آبان ۱۴۰۵ کارت و
    // فهرست ثبت حذف‌شده را می‌شمردند و ۱٬۳۵۰٬۰۰۰ می‌گفتند.
    assert.equal(listed.find((item) => item.id === reza.id).balance, 450_000);
    const rezaCard = database.counterpartyCard(reza.id);
    assert.equal(rezaCard.totals.balance, 450_000);
    assert.ok(!rezaCard.lines.some((line) => line.sourceId === deleted.id), 'ردیف حذف‌شده در گردش کارت نیست');
  });
});

test('دفتر واردشده از پارسیان: ماندهٔ دفتر کل بی‌سند و حساب‌های به نام شخص — فهرست همان کارت است', () => {
  const workspace = database.createWorkspace(owner.id, { name: 'دفتر پارسیان', profileType: 'business' });
  inWorkspace(workspace, () => {
    const tables = {
      tbl_ACCGroup: [{ Code: 11, CName: 'دارايي هاي جاري' }, { Code: 21, CName: 'بدهي هاي جاري' }, { Code: 31, CName: 'حقوق صاحبان سهام' }],
      tbl_Kol: [
        { Code: 10, CName: 'موجودي نقد و بانک', GroupCode: 11, iType: 0 }, { Code: 12, CName: 'حسابهاي دريافتني', GroupCode: 11, iType: 0 },
        { Code: 22, CName: 'حسابهاي پرداختني', GroupCode: 21, iType: 1 }, { Code: 32, CName: 'سرمايه', GroupCode: 31, iType: 0 },
      ],
      tbl_Moeen: [{ KolCode: 10, Code: 3, CName: 'بانک ها' }, { KolCode: 12, Code: 2, CName: 'مشتریان' }, { KolCode: 22, Code: 1, CName: 'تامین کنندگان' }, { KolCode: 32, Code: 1, CName: 'سرمايه' }],
      tbl_Tafsili: [
        { KolCode: 10, MoeenCode: 3, Code: 1, CName: 'بانک ملت 1111' },
        { KolCode: 12, MoeenCode: 2, Code: 7, CName: 'شرکت نمونه بتا' }, { KolCode: 12, MoeenCode: 2, Code: 8, CName: 'علی' },
        { KolCode: 22, MoeenCode: 1, Code: 9, CName: 'تامین گستر' },
      ],
      tbl_Document: [
        { ID: 1, Sanad_Num: 1, SanadDate: '1403/01/05', KolCode: 10, MoeenCode: 3, TafsiliCode: 1, Comment: 'آورده', Bed: 900_000_000, Bes: 0, SanadComment: null },
        { ID: 2, Sanad_Num: 1, SanadDate: '1403/01/05', KolCode: 32, MoeenCode: 1, TafsiliCode: 0, Comment: 'آورده', Bed: 0, Bes: 900_000_000, SanadComment: null },
        { ID: 3, Sanad_Num: 2, SanadDate: '1403/02/05', KolCode: 12, MoeenCode: 2, TafsiliCode: 7, Comment: 'فروش', Bed: 50_000_000, Bes: 0, SanadComment: null },
        { ID: 4, Sanad_Num: 2, SanadDate: '1403/02/05', KolCode: 12, MoeenCode: 2, TafsiliCode: 8, Comment: 'فروش', Bed: 20_000_000, Bes: 0, SanadComment: null },
        { ID: 5, Sanad_Num: 2, SanadDate: '1403/02/05', KolCode: 32, MoeenCode: 1, TafsiliCode: 0, Comment: 'فروش', Bed: 0, Bes: 70_000_000, SanadComment: null },
        { ID: 6, Sanad_Num: 3, SanadDate: '1403/03/05', KolCode: 32, MoeenCode: 1, TafsiliCode: 0, Comment: 'خرید', Bed: 30_000_000, Bes: 0, SanadComment: null },
        { ID: 7, Sanad_Num: 3, SanadDate: '1403/03/05', KolCode: 22, MoeenCode: 1, TafsiliCode: 9, Comment: 'خرید', Bed: 0, Bes: 30_000_000, SanadComment: null },
      ],
      tbl_AccSetting: [{ ID: 2, Cash_K: 0, Cash_M: 0, Cash_T: 0, Sell_K: 0, Sell_M: 0, Sell_T: 0, Wage_K: 0, Wage_M: 0, Wage_T: 0, Asset_K: 0, Asset_M: 0, Asset_T: 0 }],
      tbl_VATSetting: [{ ID: 6, VATSale_K: 0, VATSale_M: 0, VATSale_T: 0, VATBuy_K: 0, VATBuy_M: 0, VATBuy_T: 0 }],
    };
    commitParsianBackup(database.activeWorkspaceDatabase(), buildParsianBackup(tables), 'batch.bak', { createdBy: owner.id, amountUnit: 'rial', kolTypes: { 22: 'liability' } });
    completeParsianImport(database.activeWorkspaceDatabase(), { createdBy: owner.id });
    // پس از ورود، یک تعهد تازه روی همان مشتری: بخشی از ماندهٔ دفتر کل حالا سند باز دارد.
    const beta = database.listContacts().find((item) => item.name.includes('نمونه بتا'));
    assert.ok(beta, 'تفصیلی طرف حساب شخص شد');
    database.saveObligation({ title: 'فروش تازه', amount: 5_000_000, direction: 'receivable', contactId: beta.id });
    // بخشی از بدهی بی‌سند به تأمین‌کننده را شریک از جیب خودش داد (جاری شریک).
    database.saveContact({ name: 'آقای سهرابی', kind: 'person', role: 'partner' });
    const vendor = database.listContacts().find((item) => item.name.includes('تامین گستر'));
    assert.ok(vendor, 'تأمین‌کننده شخص شد');
    database.settlePayableBalanceByPartner(vendor.id, { amount: 1_000_000, paidBy: { name: 'آقای سهرابی' }, clientId: 'batch-partner-1' });
    const listed = assertSameAsCard();
    assert.ok(listed.some((item) => item.uncoveredReceivable > 0), 'ماندهٔ بی‌سند دیده می‌شود');
    assert.ok(listed.some((item) => item.uncoveredPayable > 0), 'بدهی بی‌سند دیده می‌شود');
  });
});
