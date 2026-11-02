// برگشت به پارسیان: سندی که بعد از ورود بکاپ در حساب‌یار زده می‌شود.
//
// دو ایراد از آزمون ۲۲ تراکنشی روی دفتر واقعی (۱۱ آبان ۱۴۰۵) آمد:
//  ۱) هزینه و درآمد تازه حساب بی‌کد می‌ساختند، با اینکه کدینگ پارسیان همان حساب را
//     داشت: «فروش» (با «تخفیفات فروش» هم‌امتیاز می‌شد)، «اجاره» (با «اجاره کارخانه»)،
//     «کارمزد بانکی» (با «کارمزد بانک» نمی‌خورد).
//  ۲) ردیف بانک و تنخواه بی‌تفصیلی ثبت می‌شد؛ در فایل انتقال همهٔ بانک‌ها روی
//     «بانک ها» با تفصیلی صفر می‌نشستند و کنترل آمادگی هم چیزی نمی‌گفت.
//
// خانواده: جملهٔ هزینه، جملهٔ فروش، انتقال بین دو بانک با کارمزد، خرج از تنخواه،
// وصول چک به بانک، ردیف قدیمیِ بی‌تفصیلی، حسابِ بی‌کدِ از قبل ساخته‌شده.
// منفی‌ها: «قبوض» و «خوراک» که در این کدینگ معادل روشن ندارند، تساوی بی‌نام دقیق،
// و حساب پولی‌ای که دو تفصیلی را با هم گرفته.
// دادهٔ آزمون ساختگی است (مخزن عمومی است).

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildParsianBackup } from './helpers/parsianBakFixture.js';
import { suggestChartAccount } from '../server/chartOfAccounts.js';
import { parseFinancialText } from '../shared/parser.js';

const GROUPS = [
  { Code: 11, CName: 'دارايي هاي جاري' }, { Code: 21, CName: 'بدهي هاي جاري' },
  { Code: 31, CName: 'حقوق صاحبان سهام' }, { Code: 41, CName: 'فروش و درآمدها' }, { Code: 61, CName: 'هزينه هاي فعاليت' },
];

function reverseTables() {
  const kol = [
    { Code: 10, CName: 'موجودي نقد و بانک', GroupCode: 11, iType: 0 },
    { Code: 12, CName: 'حسابهاي دريافتني', GroupCode: 11, iType: 0 },
    { Code: 32, CName: 'سرمايه', GroupCode: 31, iType: 0 },
    { Code: 50, CName: 'هزينه هاي عمومي و اداري', GroupCode: 61, iType: 1 },
    { Code: 52, CName: 'هزينه هاي مالي', GroupCode: 61, iType: 1 },
    { Code: 55, CName: 'هزينه سربار', GroupCode: 61, iType: 1 },
    { Code: 60, CName: 'فروش', GroupCode: 41, iType: 1 },
    { Code: 61, CName: 'برگشت از فروش و تخفيفات', GroupCode: 41, iType: 1 },
  ];
  const moeen = [
    { KolCode: 10, Code: 1, CName: 'صندوق' },
    { KolCode: 10, Code: 2, CName: 'تنخواه گردانها' },
    { KolCode: 10, Code: 3, CName: 'بانک ها' },
    { KolCode: 12, Code: 2, CName: 'مشتریان' },
    { KolCode: 32, Code: 1, CName: 'سرمايه' },
    { KolCode: 50, Code: 13, CName: 'هزينه پذيرايي و تشريفات' },
    { KolCode: 50, Code: 20, CName: 'هزينه اجاره محل' },
    { KolCode: 50, Code: 34, CName: 'هزينه آب و برق کارخانه' },
    { KolCode: 52, Code: 1, CName: 'هزينه کارمزد وام' },
    { KolCode: 52, Code: 2, CName: 'هزينه کارمزد بانک' },
    { KolCode: 55, Code: 2, CName: 'هزينه اجاره کارخانه 1' },
    { KolCode: 60, Code: 1, CName: 'فروش' },
    { KolCode: 61, Code: 1, CName: 'تخفيفات فروش' },
    { KolCode: 61, Code: 2, CName: 'برگشت از فروش' },
  ];
  const tafsili = [
    { KolCode: 10, MoeenCode: 2, Code: 1, CName: 'تنخواه آقای نمونه' },
    { KolCode: 10, MoeenCode: 3, Code: 1, CName: 'بانک ملت 1111' },
    { KolCode: 10, MoeenCode: 3, Code: 2, CName: 'بانک آینده 2222' },
    { KolCode: 12, MoeenCode: 2, Code: 7, CName: 'شرکت نمونه بتا' },
  ];
  let id = 1;
  let sanad = 0;
  const document = [];
  const voucher = (date, rows) => {
    sanad += 1;
    for (const [kolCode, moeenCode, taf, bed, bes, comment] of rows) {
      document.push({ ID: id++, Sanad_Num: sanad, SanadDate: date, KolCode: kolCode, MoeenCode: moeenCode, TafsiliCode: taf, Comment: comment, Bed: bed, Bes: bes, SanadComment: null });
    }
  };
  voucher('1403/01/05', [[10, 3, 1, 900_000_000, 0, 'آورده'], [10, 3, 2, 400_000_000, 0, 'آورده'], [10, 2, 1, 50_000_000, 0, 'آورده'], [32, 1, 0, 0, 1_350_000_000, 'آورده']]);
  voucher('1403/02/02', [[50, 20, 0, 20_000_000, 0, 'اجاره دفتر'], [10, 3, 1, 0, 20_000_000, 'اجاره']]);
  voucher('1403/02/09', [[12, 2, 7, 60_000_000, 0, 'فروش نسیه'], [60, 1, 0, 0, 60_000_000, 'فروش']]);
  return {
    tbl_ACCGroup: GROUPS, tbl_Kol: kol, tbl_Moeen: moeen, tbl_Tafsili: tafsili, tbl_Document: document,
    tbl_AccSetting: [{ ID: 2, Cash_K: 0, Cash_M: 0, Cash_T: 0, Sell_K: 0, Sell_M: 0, Sell_T: 0, Wage_K: 0, Wage_M: 0, Wage_T: 0, Asset_K: 0, Asset_M: 0, Asset_T: 0 }],
    tbl_VATSetting: [{ ID: 6, VATSale_K: 0, VATSale_M: 0, VATSale_T: 0, VATBuy_K: 0, VATBuy_M: 0, VATBuy_T: 0 }],
  };
}

const tempPathModule = await import('./helpers/tempPath.js');
const databasePath = tempPathModule.tempDatabase('parsian-reverse');
process.env.DATABASE_PATH = databasePath;
process.env.ADMIN_USERNAME = 'reverse-owner';
process.env.ADMIN_PASSWORD = 'x-strong-password-1234';
const database = await import(`../server/db.js?parsian-reverse=${process.pid}`);
database.ensureAdmin();
const owner = database.authenticateUser('reverse-owner', 'x-strong-password-1234');
const newWorkspace = (name) => database.createWorkspace(owner.id, { name, profileType: 'business' });
const inWorkspace = (workspace, callback) => database.runInWorkspace(workspace.id, { role: 'owner', userId: owner.id }, callback);
test.after(() => tempPathModule.removeTempDatabase(databasePath));

const { commitParsianBackup } = await import(`../server/parsianImport.js?parsian-reverse=${process.pid}`);
const { completeParsianImport } = await import(`../server/parsianPhaseB.js?parsian-reverse=${process.pid}`);

const TARGET = 'parsian-review-csv';
// اسفند ۱۴۰۳، داخل سال مالی همان بکاپ.
const ESFAND = (day) => `2025-03-${String(day).padStart(2, '0')}T08:30:00.000Z`;
const MONTH = '1403-12';

function importBackup(active) {
  commitParsianBackup(active, buildParsianBackup(reverseTables()), 'reverse.bak', {
    createdBy: owner.id, amountUnit: 'toman', kolTypes: { 50: 'expense', 52: 'expense', 55: 'expense', 60: 'income', 61: 'income' },
  });
  completeParsianImport(active, { createdBy: owner.id });
}
const accountNamed = (active, fragment) => active.prepare('SELECT id FROM accounts WHERE name LIKE ?').get(`%${fragment}%`)?.id;

/**
 * جملهٔ واقعی کاربر، از همان پارسری که سایت می‌زند؛ فقط حساب و تاریخ تعیین می‌شود.
 * `reviewed` همان چیزی است که برگهٔ ثبت بعد از تأیید کاربر می‌فرستد (CaptureSheets).
 */
function record(active, sentence, accountFragment, day) {
  const parsed = parseFinancialText(sentence, { source: 'text' }).transactions;
  assert.ok(parsed.length, `«${sentence}» فهمیده نشد`);
  database.insertTransactions({
    transcript: sentence,
    transactions: parsed.map((item) => ({ ...item, accountId: accountNamed(active, accountFragment), occurredAt: ESFAND(day), userConfirmed: true, reviewState: 'reviewed' })),
  });
}

/** ردیف‌های فایل انتقال پارسیان، از همان مسیر ساخت بستهٔ واقعی. */
function exportedRows() {
  database.fillTransferMappingsFromChart(TARGET);
  database.saveAccountingTransferSettings({
    targetSystem: TARGET, templateName: 'آزمون برگشت', templateVerified: true, fileFormat: 'csv', amountUnit: 'toman',
    columns: [
      { field: 'accountName', header: 'حساب' }, { field: 'kolCode', header: 'کل' },
      { field: 'moeenCode', header: 'معین' }, { field: 'tafsiliCode', header: 'تفصیلی' },
      { field: 'debitToman', header: 'بدهکار' }, { field: 'creditToman', header: 'بستانکار' },
    ],
  });
  const readiness = database.accountingTransferOverview(MONTH, TARGET).readiness;
  assert.equal(readiness.ready, true, JSON.stringify(readiness.checks.filter((item) => !item.passed && item.severity === 'blocker')));
  const batch = database.createAccountingTransferBatch({ targetSystem: TARGET, month: MONTH });
  const text = database.accountingTransferBatchFile(batch.id).fileData.toString('utf8').replace(/^﻿/, '');
  const [, ...lines] = text.trim().split(/\r\n/);
  return lines.map((line) => {
    const [account, kol, moeen, tafsili, debit, credit] = line.split(',').map((cell) => cell.replace(/^"|"$/g, ''));
    return { account, code: `${kol}-${moeen}-${tafsili || 0}`, debit: Number(debit || 0), credit: Number(credit || 0) };
  });
}
const failing = (id, month = MONTH) => database.accountingTransferOverview(month, TARGET).readiness.checks.find((item) => item.id === id);

// ---------------------------------------------------------------------------
// ۱) نام حساب، معین موجود پارسیان را پیدا می‌کند
// ---------------------------------------------------------------------------

const CHART = reverseTables().tbl_Moeen.map((row) => {
  const type = [50, 52, 55].includes(row.KolCode) ? 'expense' : [60, 61].includes(row.KolCode) ? 'income' : 'asset';
  const code = `${row.KolCode}${String(row.Code).padStart(4, '0')}`;
  return { id: code, code, name: row.CName, level: 'subsidiary', type, active: 1, postable: true, role: '' };
});
const suggest = (name, type = 'expense') => suggestChartAccount({ name, type, sourceKind: `${type}-category`, sourceKey: name }, CHART, { confidentOnly: true })?.code || null;

test('نام دقیق، تساوی امتیاز را می‌شکند: فروش، اجاره، کارمزد بانکی', () => {
  assert.equal(suggest('فروش', 'income'), '600001', '«فروش» نه «تخفیفات فروش»');
  assert.equal(suggest('اجاره'), '500020', '«اجاره» همان «هزینه اجاره محل» است، نه «اجاره کارخانه»');
  assert.equal(suggest('کارمزد بانکی'), '520002', '«کارمزد بانکی» همان «کارمزد بانک» است، نه «کارمزد وام»');
  assert.equal(suggest('هزينه کارمزد بانک'), '520002', 'نام خود پارسیان با ي عربی');
});

test('منفی‌ها: نام بی‌معادل یا تساوی بی‌نام دقیق، پیشنهادی نمی‌سازد', () => {
  // «قبوض» می‌تواند آب و برق، گاز یا تلفن باشد؛ «خوراک» می‌تواند غذا یا پذیرایی.
  assert.equal(suggest('قبوض'), null);
  assert.equal(suggest('خوراک'), null);
  // «کارمزد» هم به کارمزد بانک می‌خورد هم به کارمزد وام و هیچ‌کدام دقیقاً «کارمزد» نیست.
  assert.equal(suggest('کارمزد'), null);
});

// ---------------------------------------------------------------------------
// ۲) خانوادهٔ ثبت تازه روی دفتر واردشده و فایل انتقال
// ---------------------------------------------------------------------------

test('خانوادهٔ ثبت تازه: هر ردیف کد پارسیان و تفصیلی بانک خودش را دارد', () => {
  inWorkspace(newWorkspace('برگشت پارسیان'), () => {
    const active = database.activeWorkspaceDatabase();
    importBackup(active);
    // جمله‌های آزمون ۱۱ آبان روی سایت.
    record(active, '۱۵ میلیون تومن اجاره دفتر رو از بانک ملت پرداخت کردیم', 'ملت', 5);
    record(active, '۸ میلیون تومن فروش نقدی داشتیم، پولش رو ریختن تو بانک آینده', 'آینده', 6);
    record(active, '۱۲ هزار تومن کارمزد بانک ملت پرداخت شد', 'ملت', 8);
    record(active, 'کرایه حمل بار ۱ میلیون و ۸۰۰ تومن از تنخواه آقای نمونه دادیم', 'تنخواه', 8);
    database.transferWithFee({ fromAccountId: accountNamed(active, 'ملت'), toAccountId: accountNamed(active, 'آینده'), amount: 300_000_000, fee: 15_000, occurredAt: ESFAND(13), note: 'انتقال پایا از ملت به آینده' });

    // حساب پارسیان نامش را نگه می‌دارد؛ دفتر با نرم‌افزار دفتر هم‌زبان می‌ماند.
    assert.ok(active.prepare("SELECT 1 FROM ledger_accounts WHERE name='هزينه اجاره محل'").get(), 'نام حساب پارسیان عوض شد');
    assert.ok(active.prepare("SELECT 1 FROM ledger_accounts WHERE name='فروش'").get());

    // «حمل» در این کدینگ معادل ندارد: باید بی‌کد بماند و جلوی خروجی را بگیرد، نه حدس.
    const chart = failing('chart');
    assert.equal(chart.passed, false);
    assert.equal(chart.count, 1, 'فقط «حمل‌ونقل» بی‌معادل است');
    assert.equal(failing('analytic-required').passed, true);
    // حسابدار یک بار معین «حمل» را تعیین می‌کند؛ اینجا همان «پذیرایی» به‌جای حدس آزمون.
    const freight = active.prepare("SELECT id FROM ledger_accounts WHERE source_kind='expense-category' AND chart_account_id IS NULL").get();
    database.mapLedgerAccount(freight.id, active.prepare("SELECT id FROM chart_accounts WHERE code='500013'").get().id);

    const rows = exportedRows();
    const codes = rows.map((row) => `${row.code} ${row.debit ? 'D' : 'C'}${row.debit || row.credit}`).sort();
    assert.deepEqual(codes, [
      '10-2-1 C1800000',
      '10-3-1 C12000', '10-3-1 C15000', '10-3-1 C15000000', '10-3-1 C300000000',
      '10-3-2 D300000000', '10-3-2 D8000000',
      '50-13-0 D1800000', '50-20-0 D15000000',
      '52-2-0 D12000', '52-2-0 D15000',
      '60-1-0 C8000000',
    ].sort());
  });
});

test('وصول چک به بانک، تفصیلی همان بانک را می‌برد', () => {
  inWorkspace(newWorkspace('برگشت چک'), () => {
    const active = database.activeWorkspaceDatabase();
    importBackup(active);
    const customer = active.prepare("SELECT id FROM contacts WHERE name LIKE '%نمونه بتا%'").get();
    const cheque = database.recordCheque({ direction: 'receivable', against: 'receivable', amount: 40_000_000, contactId: customer.id, occurredAt: ESFAND(14), dueAt: ESFAND(18), note: 'چک از شرکت نمونه بتا بابت بدهی قبلی' });
    database.clearCheque(cheque.id, { accountId: accountNamed(active, 'آینده'), occurredAt: ESFAND(18) });
    const bankLine = active.prepare(`SELECT a.external_code AS taf FROM journal_lines l JOIN journal_entries e ON e.id=l.entry_id
      JOIN ledger_accounts la ON la.id=l.account_id LEFT JOIN analytic_accounts a ON a.id=l.analytic_id
      WHERE e.source_type='cheque_clear' AND la.source_kind='operational-account'`).get();
    assert.equal(bankLine.taf, '2');
  });
});

test('ردیف قدیمیِ بی‌تفصیلی بانک، در فایل تفصیلی بانکش را می‌گیرد', () => {
  inWorkspace(newWorkspace('برگشت ردیف قدیمی'), () => {
    const active = database.activeWorkspaceDatabase();
    importBackup(active);
    record(active, '۱۵ میلیون تومن اجاره دفتر رو از بانک ملت پرداخت کردیم', 'ملت', 5);
    // همان چیزی که سندهای پیش از اصلاح روی سایت دارند.
    active.prepare(`UPDATE journal_lines SET analytic_id=NULL WHERE account_id IN
      (SELECT id FROM ledger_accounts WHERE source_kind='operational-account')
      AND entry_id IN (SELECT id FROM journal_entries WHERE source_type='transaction')`).run();
    const rows = exportedRows();
    assert.deepEqual(rows.map((row) => row.code).sort(), ['10-3-1', '50-20-0']);
  });
});

test('حساب «اجاره»ِ بی‌کدِ از قبل ساخته‌شده، در ثبت بعدی کد می‌گیرد', () => {
  inWorkspace(newWorkspace('برگشت حساب قدیمی'), () => {
    const active = database.activeWorkspaceDatabase();
    importBackup(active);
    // حسابی که نسخهٔ قبل بی‌معین ساخته بود.
    active.prepare(`INSERT INTO ledger_accounts (id,code,name,type,normal_side,source_kind,source_key)
      VALUES ('old-rent','5990','اجاره','expense','debit','expense-category','اجاره')`).run();
    record(active, '۱۵ میلیون تومن اجاره دفتر رو از بانک ملت پرداخت کردیم', 'ملت', 5);
    const mapped = active.prepare(`SELECT c.code FROM ledger_accounts la JOIN chart_accounts c ON c.id=la.chart_account_id WHERE la.id='old-rent'`).get();
    assert.equal(mapped?.code, '500020');
  });
});

test('منفی: حساب پولی‌ای که دو تفصیلی را با هم گرفته، تفصیلی حدسی نمی‌گیرد و خروجی می‌ایستد', () => {
  inWorkspace(newWorkspace('برگشت مبهم'), () => {
    const active = database.activeWorkspaceDatabase();
    importBackup(active);
    // هر دو بانک به یک حساب عملیاتی بسته شده‌اند.
    const mellat = active.prepare("SELECT ledger_account_id AS ledgerId FROM parsian_money_units u JOIN analytic_accounts a ON a.id=u.analytic_id WHERE a.name LIKE '%ملت%'").get();
    active.prepare(`UPDATE parsian_money_units SET ledger_account_id=?, account_id=(SELECT account_id FROM parsian_money_units WHERE ledger_account_id=? LIMIT 1)
      WHERE analytic_id IN (SELECT id FROM analytic_accounts WHERE name LIKE '%آینده%')`).run(mellat.ledgerId, mellat.ledgerId);
    record(active, '۱۵ میلیون تومن اجاره دفتر رو از بانک ملت پرداخت کردیم', 'ملت', 5);
    const gap = failing('analytic-required');
    assert.equal(gap.passed, false, 'ردیف بانک بی‌تفصیلی باید جلوی خروجی را بگیرد');
    assert.ok(gap.analyticRequiredGaps.some((item) => item.moeenName === 'بانک ها'));
  });
});

test('سندهای قبلی روی حساب «فروش»ِ بی‌کد، با باز شدن صفحهٔ خروجی کد می‌گیرند', () => {
  inWorkspace(newWorkspace('برگشت سند قبلی'), () => {
    const active = database.activeWorkspaceDatabase();
    importBackup(active);
    // همان چیزی که روی سایت مانده: حساب بی‌معین «فروش» که پیش از اصلاح ساخته شد.
    active.prepare(`INSERT INTO ledger_accounts (id,code,name,type,normal_side,source_kind,source_key)
      VALUES ('old-sales','4990','فروش','income','credit','income-category','فروش')`).run();
    database.accountingTransferOverview(MONTH, TARGET);
    const mapped = active.prepare(`SELECT c.code FROM ledger_accounts la JOIN chart_accounts c ON c.id=la.chart_account_id WHERE la.id='old-sales'`).get();
    assert.equal(mapped?.code, '600001');
    // «قبوض» معادل روشن ندارد و بی‌کد می‌ماند.
    active.prepare(`INSERT INTO ledger_accounts (id,code,name,type,normal_side,source_kind,source_key)
      VALUES ('old-bills','5991','قبوض','expense','debit','expense-category','قبوض')`).run();
    database.accountingTransferOverview(MONTH, TARGET);
    assert.equal(active.prepare("SELECT chart_account_id AS chart FROM ledger_accounts WHERE id='old-bills'").get().chart, null);
  });
});
