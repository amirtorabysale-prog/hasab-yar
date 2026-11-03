// پایلوت دفتر حسابداری: عددها از خود دفتر، و بدون دادهٔ کافی هیچ ادعایی.
//
// خانواده:
//  - سند حساب‌یار: ثبت گفتاری، فاکتور کالا (خروج انبارش جدا شمرده نمی‌شود)، سند معکوس
//    (اصلاح شمرده می‌شود، سند نه)، سند واردشده از بکاپ پارسیان (هیچ‌کدام).
//  - زمان فعال: سقف دقیقه، سقف روز، روز بیرون از بازه.
//  - مبنای پارسیان: نشست کوتاه‌تر از یک دقیقه، بی‌سند، یا بیش از دوازده ساعت پذیرفته نمی‌شود.
//  - مقایسه: زیر آستانه null با دلیل؛ بالای آستانه عدد دقیق؛ جمع چند پرونده از جمع‌ها.
//  - دسترسی: تپش برای هر عضو، گزارش برای حسابدار، پاک‌کردن زمان‌سنجی برای مدیر.
// دادهٔ آزمون ساختگی است.

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildParsianBackup } from './helpers/parsianBakFixture.js';
import { tempDatabase, removeTempDatabase } from './helpers/tempPath.js';

const databasePath = tempDatabase('office-pilot');
process.env.DATABASE_PATH = databasePath;
process.env.ADMIN_USERNAME = 'pilot-owner';
process.env.ADMIN_PASSWORD = 'x-strong-password-1234';
const database = await import(`../server/db.js?office-pilot=${process.pid}`);
const pilot = await import(`../server/pilot.js?office-pilot=${process.pid}`);
const { minimumRoleForRequest } = await import(`../server/access.js?office-pilot=${process.pid}`);
const { pathNeedsProfessional } = await import('../shared/experience.js');
const { commitParsianBackup } = await import(`../server/parsianImport.js?office-pilot=${process.pid}`);
const { readWorkbook } = await import(`../server/spreadsheet.js?office-pilot=${process.pid}`);
database.ensureAdmin();
const owner = database.authenticateUser('pilot-owner', 'x-strong-password-1234');
const fileA = database.createWorkspace(owner.id, { name: 'پروندهٔ الف', profileType: 'business' });
const fileB = database.createWorkspace(owner.id, { name: 'پروندهٔ ب', profileType: 'business' });
const inWorkspace = (workspace, callback) => database.runInWorkspace(workspace.id, { ...workspace, role: 'owner', userId: owner.id }, callback);
test.after(() => removeTempDatabase(databasePath));

const NOW = new Date('2025-03-20T12:00:00Z'); // ۳۰ اسفند ۱۴۰۳
const RANGE = { fromDay: '2025-03-01', toDay: '2025-03-20' };
const db = () => database.activeWorkspaceDatabase();
const at = (day) => `${day}T08:00:00.000Z`;
// زمان ساخت ردیف همان «حالا»ی پایگاه است؛ برای آزمون به روزی داخل بازه برده می‌شود.
const stampAll = (day) => {
  for (const table of ['journal_entries', 'transactions', 'invoices']) db().prepare(`UPDATE ${table} SET created_at=?`).run(`${day} 08:00:00`);
};

const TABLES = {
  tbl_ACCGroup: [{ Code: 11, CName: 'دارايي هاي جاري' }, { Code: 31, CName: 'حقوق صاحبان سهام' }],
  tbl_Kol: [{ Code: 10, CName: 'موجودي نقد', GroupCode: 11, iType: 0 }, { Code: 32, CName: 'سرمايه', GroupCode: 31, iType: 0 }],
  tbl_Moeen: [{ KolCode: 10, Code: 1, CName: 'صندوق' }, { KolCode: 32, Code: 1, CName: 'سرمايه' }],
  tbl_Tafsili: [],
  tbl_Document: [
    { ID: 1, Sanad_Num: 1, SanadDate: '1403/12/02', KolCode: 10, MoeenCode: 1, TafsiliCode: 0, Comment: 'آورده', Bed: 500_000_000, Bes: 0, SanadComment: null },
    { ID: 2, Sanad_Num: 1, SanadDate: '1403/12/02', KolCode: 32, MoeenCode: 1, TafsiliCode: 0, Comment: 'آورده', Bed: 0, Bes: 500_000_000, SanadComment: null },
  ],
  tbl_AccSetting: [{ ID: 2, Cash_K: 0, Cash_M: 0, Cash_T: 0, Sell_K: 0, Sell_M: 0, Sell_T: 0, Wage_K: 0, Wage_M: 0, Wage_T: 0, Asset_K: 0, Asset_M: 0, Asset_T: 0 }],
  tbl_VATSetting: [{ ID: 6, VATSale_K: 0, VATSale_M: 0, VATSale_T: 0, VATBuy_K: 0, VATBuy_M: 0, VATBuy_T: 0 }],
};

test('سند حساب‌یار: ثبت و فاکتور شمرده می‌شوند؛ خروج انبار، معکوس و بکاپ پارسیان نه', () => inWorkspace(fileA, () => {
  commitParsianBackup(db(), buildParsianBackup(TABLES), 'pilot.bak', { createdBy: owner.id, amountUnit: 'toman' });
  database.saveAccount({ id: 'cash', name: 'صندوق نقدی', kind: 'cash', openingBalance: 900_000_000 });
  const ids = database.insertTransactions({ transcript: 'هزینه‌ها', transactions: [
    { amount: 2_000_000, type: 'expense', category: 'قبوض', rawText: 'قبض برق', occurredAt: at('2025-03-05') },
    { amount: 3_000_000, type: 'expense', category: 'اجاره', rawText: 'اجاره', occurredAt: at('2025-03-05') },
  ] });
  // فاکتور کالا: یک سند فاکتور و یک سند خروج انبار؛ فقط اولی کار کاربر است.
  const product = database.saveProduct({ name: 'کالای نمونه', unit: 'عدد' });
  database.adjustStock(product.id, { quantity: 10, unitCost: 100_000, note: 'موجودی اول' });
  database.createInvoice({ documentType: 'sales', customerName: 'شرکت نمونه آلفا', items: [{ title: 'کالای نمونه', productId: product.id, quantity: 2, unitPrice: 300_000 }], issueNow: true, issuedAt: at('2025-03-06') });
  // اصلاح: یک ثبت حذف و سندش معکوس می‌شود.
  database.deleteTransaction(ids[0]);
  stampAll('2025-03-10');

  const file = database.pilotReport({ ...RANGE }, NOW).files[0];
  const bySource = Object.fromEntries(file.volume.documentsBySource.map((item) => [item.source, item.count]));
  assert.equal(bySource.inventory_movement, undefined, 'خروج انبار سند کار کاربر نیست');
  assert.equal(bySource['manual-batch'], undefined, 'سند بکاپ پارسیان شمرده نمی‌شود');
  assert.equal(bySource.invoice, 1);
  // ثبتی که برای بررسی معلق ماند سند ندارد؛ مرجع، خودِ سندهای عادی ثبت‌ها در دفتر است.
  const posted = db().prepare("SELECT COUNT(*) AS n FROM journal_entries WHERE source_type='transaction' AND entry_kind='normal'").get().n;
  assert.ok(posted >= 1);
  assert.equal(bySource.transaction, posted, JSON.stringify(bySource));
  assert.equal(file.quality.corrections, 1, 'معکوسِ ثبت حذف‌شده یک اصلاح است');
  assert.equal(file.volume.captureTotal, 2);
}));

test('زمان فعال: سقف دقیقه و روز، و فقط روزهای بازه', () => inWorkspace(fileA, () => {
  const record = (day, seconds) => pilot.recordActivity(db(), { userId: owner.id, day, seconds });
  assert.equal(record('2025-03-05', 500).activeSeconds, 60, 'هر تپش حداکثر ۶۰ ثانیه');
  for (let index = 0; index < 900; index += 1) record('2025-03-06', 60);
  assert.equal(db().prepare("SELECT active_seconds AS s FROM pilot_activity WHERE day='2025-03-06'").get().s, pilot.DAILY_ACTIVE_CAP_SECONDS);
  record('2025-02-01', 60); // بیرون از بازه
  assert.equal(record('2025-03-07', 0), null);
  assert.equal(database.pilotReport({ ...RANGE }, NOW).files[0].time.activeSeconds, 60 + pilot.DAILY_ACTIVE_CAP_SECONDS);
}));

test('مبنای پارسیان: نشست نامعتبر پذیرفته نمی‌شود', () => inWorkspace(fileA, () => {
  const save = (values) => database.savePilotBaseline({ startedAt: at('2025-03-08'), ...values });
  assert.throws(() => save({ endedAt: '2025-03-08T08:00:30.000Z', documents: 3 }), /دست‌کم یک دقیقه/);
  assert.throws(() => save({ endedAt: '2025-03-08T09:00:00.000Z', documents: 0 }), /تعداد سندهای/);
  assert.throws(() => save({ endedAt: '2025-03-08T21:00:01.000Z', documents: 5 }), /دوازده ساعت/);
}));

test('مقایسه: زیر آستانه هیچ عدد صرفه‌جویی؛ دلیل‌ها گفته می‌شوند', () => {
  const result = pilot.pilotComparison({ documents: 5, activeSeconds: 600, baseline: pilot.summarizeBaselines([{ durationSeconds: 1200, documents: 4 }]), days: 20 });
  assert.equal(result.sufficient, false);
  assert.equal(result.savedPercent, null);
  assert.equal(result.savedHoursPerMonth, null);
  assert.equal(result.reasons.length, 4);
});

test('مقایسه: بالای آستانه عدد دقیق', () => {
  // حساب‌یار: ۴۰ سند در ۴۰۰ دقیقه = ۱۰ دقیقه برای هر سند. پارسیان: ۳ نشست، ۳۰ سند، ۴۵۰ دقیقه = ۱۵.
  const baseline = pilot.summarizeBaselines([
    { durationSeconds: 150 * 60, documents: 10 }, { durationSeconds: 150 * 60, documents: 10 }, { durationSeconds: 150 * 60, documents: 10 },
  ]);
  const result = pilot.pilotComparison({ documents: 40, activeSeconds: 400 * 60, baseline, days: 20 });
  assert.equal(result.sufficient, true);
  assert.equal(result.hesabyarSecondsPerDocument, 600);
  assert.equal(result.baselineSecondsPerDocument, 900);
  assert.equal(Math.round(result.savedPercent * 1000) / 1000, 33.333);
  // ۴۰ سند در ۲۰ روز = ۶۰ سند در ماه؛ ۶۰ × ۵ دقیقه = ۵ ساعت.
  assert.equal(result.documentsPerMonth, 60);
  assert.equal(result.savedHoursPerMonth, 5);
});

test('مقایسه: حساب‌یار کندتر از پارسیان، صرفه‌جویی منفی گزارش می‌شود، نه پنهان', () => {
  const baseline = pilot.summarizeBaselines([{ durationSeconds: 3000, documents: 10 }, { durationSeconds: 3000, documents: 10 }, { durationSeconds: 3000, documents: 10 }]);
  const result = pilot.pilotComparison({ documents: 30, activeSeconds: 30 * 600, baseline, days: 30 });
  assert.equal(result.sufficient, true);
  assert.equal(result.savedSecondsPerDocument, -300);
  assert.ok(result.savedPercent < 0);
});

test('همهٔ پرونده‌ها: جمع از جمع‌ها، نه میانگین نسبت‌ها؛ زمان هر کاربر جدا', () => {
  inWorkspace(fileB, () => {
    database.saveAccount({ id: 'cash', name: 'صندوق نقدی', kind: 'cash', openingBalance: 100_000_000 });
    database.insertTransactions({ transcript: 'فروش', transactions: [{ amount: 1_000_000, type: 'income', category: 'فروش', rawText: 'فروش نقدی', occurredAt: at('2025-03-09') }] });
    stampAll('2025-03-09');
    pilot.recordActivity(db(), { userId: owner.id, day: '2025-03-09', seconds: 60 });
    database.savePilotBaseline({ startedAt: at('2025-03-09'), endedAt: '2025-03-09T08:30:00.000Z', documents: 6, rows: 20 });
  });
  const report = inWorkspace(fileA, () => database.pilotReport({ scope: 'portfolio', ...RANGE }, NOW));
  assert.equal(report.scope, 'portfolio');
  // پروندهٔ پیش‌فرضِ مالک هم عضویت اوست.
  assert.equal(report.summary.fileCount, database.listUserWorkspaces(owner.id).filter((item) => item.profileType === 'business').length);
  assert.ok(['پروندهٔ الف', 'پروندهٔ ب'].every((name) => report.files.some((file) => file.workspace.name === name)));
  assert.equal(report.summary.volume.documents, report.files.reduce((sum, file) => sum + file.volume.documents, 0));
  const ready = report.files.reduce((sum, file) => sum + file.volume.captureReady, 0);
  const total = report.files.reduce((sum, file) => sum + file.volume.captureTotal, 0);
  assert.equal(report.summary.quality.readyRate, ready / total);
  assert.equal(report.summary.people.length, 1);
  assert.equal(report.summary.people[0].files, 2);
  assert.equal(report.summary.baseline.sessions, 1);
});

test('خروجی اکسل: همهٔ شیت‌ها، با تعریف شاخص‌ها؛ «دادهٔ کافی نیست» به‌جای صفر', () => {
  const { buffer, report } = inWorkspace(fileA, () => database.pilotReportWorkbook({ scope: 'portfolio', ...RANGE }, NOW));
  const sheets = readWorkbook(buffer);
  assert.deepEqual(sheets.map((sheet) => sheet.name), ['خلاصه', 'پرونده‌ها', 'زمان‌سنجی پارسیان', 'کاربران', 'تعریف شاخص‌ها']);
  assert.equal(sheets[4].rows.length, report.definitions.length + 1);
  const saving = sheets[0].rows.find((row) => row[0] === 'صرفه‌جویی (درصد)');
  assert.equal(saving[1], 'دادهٔ کافی نیست');
});

test('دسترسی و مرز تجربه', () => {
  assert.equal(minimumRoleForRequest('POST', '/office-pilot/heartbeat'), 'viewer');
  assert.equal(minimumRoleForRequest('GET', '/office-pilot/report'), 'accountant');
  assert.equal(minimumRoleForRequest('POST', '/office-pilot/baselines'), 'accountant');
  assert.equal(minimumRoleForRequest('DELETE', '/office-pilot/baselines/x'), 'manager');
  assert.equal(pathNeedsProfessional('/office-pilot/heartbeat'), false);
  assert.equal(pathNeedsProfessional('/office-pilot/report'), true);
});
