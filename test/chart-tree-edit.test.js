import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { tempDatabase, removeTempDatabase } from './helpers/tempPath.js';
import {
  chartCodingStyle, composeChildChartCode, ensureChartSchema, importChartOfAccounts, parseChartCsv, saveChartAccount,
} from '../server/chartOfAccounts.js';
import { ensureAccountingSchema } from '../server/accounting/ledgerAccounts.js';

/**
 * ویرایش کدینگ از درخت — خانوادهٔ «ساخت و ویرایش یک حساب».
 *
 * اعضا: کدینگ پیشوندی (الگوی حساب‌یار)، کدینگ سطحی پارسیان (کل بی‌والد، معین = کل + چهار رقم،
 * کد سطح = کد اصیل)، کدینگ سطحی اکسلی (دو رقم)، تغییر نام، غیرفعال و فعال‌کردن، و مسیر سرور
 * که حساب دفتر را می‌سازد. پیش از این، مسیر ذخیره فقط سبک پیشوندی را می‌شناخت، «کد سطح» را
 * نمی‌نوشت، کدِ تکراری را بی‌صدا بازنویسی می‌کرد و حسابِ غیرفعال را دیگر فعال نمی‌کرد.
 */
const PREFIX_CSV = [
  'کد,نام,سطح,کد والد,نوع',
  '1,دارایی‌های جاری,گروه,,دارایی',
  '11,موجودی نقد و بانک,کل,1,دارایی',
  '1101,صندوق,معین,11,دارایی',
  '12,دریافتنی‌ها,کل,1,دارایی',
  '8,هزینه‌ها,گروه,,هزینه',
  '81,هزینه‌های عملیاتی,کل,8,هزینه',
].join('\n');

// کل بی‌والد و معینِ «کل + چهار رقم» با کد سطح اصیل: همان چیزی که ورود بکاپ پارسیان می‌سازد.
const PARSIAN_ROWS = [
  { code: '101', name: 'موجودی نقد', level: 'general', type: 'asset', parentCode: '', levelCode: '101' },
  { code: '1010001', name: 'صندوق', level: 'subsidiary', type: 'asset', parentCode: '101', levelCode: '1' },
  { code: '1010002', name: 'بانک نمونه', level: 'subsidiary', type: 'asset', parentCode: '101', levelCode: '2' },
  { code: '601', name: 'هزینه‌ها', level: 'general', type: 'expense', parentCode: '', levelCode: '601' },
];

const EXCEL_SEGMENTED_CSV = [
  'کد,نام,سطح,کد والد,نوع,کد سطح',
  '10,صندوق,کل,,دارایی,10',
  '1001,صندوق اصلی,معین,10,دارایی,1',
  '50,هزینه‌ها,کل,,هزینه,50',
].join('\n');

function ledger(rows, options) {
  const database = new DatabaseSync(':memory:');
  ensureAccountingSchema(database);
  ensureChartSchema(database);
  importChartOfAccounts(database, rows, options);
  return database;
}
const byCode = (database, code) => database.prepare('SELECT * FROM chart_accounts WHERE code=?').get(code);

test('کدینگ پیشوندی: معین تازه با کد والد و دنباله ساخته می‌شود و کد سطحش همان دنباله است', () => {
  const database = ledger(parseChartCsv(PREFIX_CSV).rows);
  assert.equal(chartCodingStyle(database), 'prefix');
  const item = saveChartAccount(database, { create: true, parentCode: '11', levelCode: '۰۲', name: 'بانک نمونه' });
  assert.equal(item.code, '1102');
  assert.equal(item.level, 'subsidiary');
  assert.equal(item.type, 'asset');
  assert.equal(item.level_code, '02');
  assert.equal(item.parent_id, byCode(database, '11').id);
});

test('کدینگ پیشوندی: کلِ تازه زیر گروه و گروهِ تازهٔ ریشه', () => {
  const database = ledger(parseChartCsv(PREFIX_CSV).rows);
  const general = saveChartAccount(database, { create: true, parentCode: '8', levelCode: '2', name: 'هزینه‌های مالی' });
  assert.deepEqual([general.code, general.level, general.type, general.level_code], ['82', 'general', 'expense', '2']);
  const group = saveChartAccount(database, { create: true, code: '9', level: 'group', type: 'income', name: 'سایر درآمدها' });
  assert.deepEqual([group.code, group.level, group.parent_id, group.level_code], ['9', 'group', null, '9']);
});

test('کدینگ پارسیان: معین تازه = کل + چهار رقم، کد سطح = همان عددی که کاربر نوشت', () => {
  const database = ledger(PARSIAN_ROWS, { codingStyle: 'segmented' });
  assert.equal(chartCodingStyle(database), 'segmented');
  const item = saveChartAccount(database, { create: true, parentCode: '101', levelCode: '۷', name: 'تنخواه' });
  assert.equal(item.code, '1010007');
  assert.equal(item.level_code, '7');
  // کلِ بی‌معین هم با همان قاعدهٔ دفتر کد می‌گیرد.
  assert.equal(saveChartAccount(database, { create: true, parentCode: '601', levelCode: '0012', name: 'حمل' }).code, '6010012');
  assert.equal(byCode(database, '6010012').level_code, '12');
});

test('کدینگ پارسیان: کلِ تازهٔ بی‌والد و تغییر نامِ کلِ ریشه رد نمی‌شود', () => {
  const database = ledger(PARSIAN_ROWS, { codingStyle: 'segmented' });
  const kol = saveChartAccount(database, { create: true, code: '205', level: 'general', type: 'liability', name: 'پرداختنی‌ها' });
  assert.deepEqual([kol.code, kol.parent_id, kol.level_code], ['205', null, '205']);
  const renamed = saveChartAccount(database, { id: byCode(database, '101').id, name: 'موجودی نقد و بانک' });
  assert.deepEqual([renamed.name, renamed.code, renamed.level_code], ['موجودی نقد و بانک', '101', '101']);
});

test('کدینگ سطحی اکسلی: دنبالهٔ دورقمیِ خودِ دفتر نگه داشته می‌شود', () => {
  const database = ledger(parseChartCsv(EXCEL_SEGMENTED_CSV).rows);
  assert.equal(chartCodingStyle(database), 'segmented');
  const item = saveChartAccount(database, { create: true, parentCode: '10', levelCode: '3', name: 'صندوق شعبه' });
  assert.deepEqual([item.code, item.level_code], ['1003', '3']);
});

test('کد کامل از کد والد و کد سطح', () => {
  assert.equal(composeChildChartCode('11', '02'), '1102');
  assert.equal(composeChildChartCode('101', '7', { style: 'segmented', width: 4 }), '1010007');
  assert.equal(composeChildChartCode('10', '۳', { style: 'segmented', width: 2 }), '1003');
  assert.equal(composeChildChartCode('', '9'), '9');
  assert.equal(composeChildChartCode('11', ''), '');
});

test('منفی: کدِ تکراری، کد سطحِ تکراری زیر همان کل، والدِ ناموجود و معینِ زیرِ معین ساخته نمی‌شود', () => {
  const prefix = ledger(parseChartCsv(PREFIX_CSV).rows);
  assert.throws(() => saveChartAccount(prefix, { create: true, parentCode: '11', levelCode: '01', name: 'نام دیگر' }), /از قبل در کدینگ هست/);
  assert.equal(byCode(prefix, '1101').name, 'صندوق');
  assert.throws(() => saveChartAccount(prefix, { create: true, parentCode: '77', levelCode: '1', name: 'بی‌والد' }), /والد با کد 77/);
  assert.throws(() => saveChartAccount(prefix, { create: true, parentCode: '1101', levelCode: '1', name: 'زیر معین' }), /سطح و نوع/);
  assert.throws(() => saveChartAccount(prefix, { create: true, parentCode: '11', levelCode: '03', name: '' }), /نام حساب خالی/);
  assert.throws(() => saveChartAccount(prefix, { create: true, parentCode: '11', levelCode: 'الف', name: 'کد غلط' }), /کد حساب/);

  const parsian = ledger(PARSIAN_ROWS, { codingStyle: 'segmented' });
  assert.throws(() => saveChartAccount(parsian, { create: true, parentCode: '101', levelCode: '0002', name: 'بانک دوم' }), /از قبل در کدینگ هست/);
  assert.equal(parsian.prepare('SELECT COUNT(*) AS count FROM chart_accounts').get().count, PARSIAN_ROWS.length);
});

test('تغییر نام: کد، سطح، نوع، والد و کد سطح دست نمی‌خورد، حتی اگر در درخواست بیاید', () => {
  const database = ledger(parseChartCsv(PREFIX_CSV).rows);
  const before = byCode(database, '1101');
  const after = saveChartAccount(database, { id: before.id, name: 'صندوق مرکزی', code: '9999', level: 'group', type: 'expense', parentCode: '8' });
  assert.equal(after.name, 'صندوق مرکزی');
  for (const field of ['code', 'level', 'type', 'parent_id', 'level_code']) assert.equal(after[field], before[field], field);
  assert.throws(() => saveChartAccount(database, { id: 'no-such-id', name: 'هیچ' }), /در کدینگ نیست/);
});

test('غیرفعال‌کردن: حسابِ دارای زیرحسابِ فعال نه؛ برگِ بی‌استفاده بله؛ فعال‌کردنِ دوباره هم بله', () => {
  const database = ledger(parseChartCsv(PREFIX_CSV).rows);
  assert.throws(() => saveChartAccount(database, { id: byCode(database, '11').id, active: false }), /زیرحسابِ فعال/);
  const leaf = saveChartAccount(database, { id: byCode(database, '1101').id, active: false });
  assert.equal(leaf.active, 0);
  // حالا والد بی‌فرزندِ فعال است و خاموش می‌شود؛ فرزندِ والدِ خاموش روشن نمی‌شود.
  assert.equal(saveChartAccount(database, { id: byCode(database, '11').id, active: false }).active, 0);
  assert.throws(() => saveChartAccount(database, { id: leaf.id, active: true }), /والد غیرفعال/);
  assert.equal(saveChartAccount(database, { id: byCode(database, '11').id, active: true }).active, 1);
  assert.equal(saveChartAccount(database, { id: leaf.id, active: true }).active, 1);
  // ذخیره‌ای که از فعال‌بودن حرفی نمی‌زند وضعیت را عوض نمی‌کند.
  saveChartAccount(database, { id: leaf.id, active: false });
  assert.equal(saveChartAccount(database, { id: leaf.id, name: 'صندوق' }).active, 0);
});

// ── مسیر سرور: حساب دفتر، سند و نگاشت ────────────────────────────────────────
const databasePath = tempDatabase('chart-tree');
process.env.DATABASE_PATH = databasePath;
process.env.ADMIN_USERNAME = 'tree-owner';
process.env.ADMIN_PASSWORD = 'tree-strong-password-123456';
const db = await import(`../server/db.js?tree=${process.pid}`);
db.ensureAdmin();
const owner = db.authenticateUser('tree-owner', 'tree-strong-password-123456');
const workspace = db.createWorkspace(owner.id, { name: 'شرکت نمونه آلفا', profileType: 'business' });
const inWorkspace = (callback) => db.runInWorkspace(workspace.id, { role: 'owner', userId: owner.id }, callback);

test('مسیر سرور: معینِ تازه حساب دفتر می‌گیرد، نامش با تغییر نام یکی می‌ماند و با خاموشی خاموش می‌شود', () => {
  inWorkspace(() => {
    db.installChartTemplate();
    const overview = db.chartOverview();
    assert.equal(overview.codingStyle, 'prefix');
    const parent = overview.accounts.find((item) => item.level === 'general' && item.type === 'expense');
    const taken = new Set(overview.accounts.map((item) => item.code));
    const levelCode = ['91', '92', '93', '94', '95', '96', '97', '98', '99'].find((part) => !taken.has(`${parent.code}${part}`));
    const item = db.saveChartAccountEntry({ create: true, parentCode: parent.code, levelCode, name: 'هزینهٔ نمونه' });
    const database = db.activeWorkspaceDatabase();
    const ledgerRow = () => database.prepare("SELECT name,active FROM ledger_accounts WHERE chart_account_id=? AND source_kind='chart-account'").get(item.id);
    assert.equal(ledgerRow().name, 'هزینهٔ نمونه');
    assert.equal(db.chartOverview().accounts.find((row) => row.id === item.id).mappedAccounts, 1);

    db.saveChartAccountEntry({ id: item.id, name: 'هزینهٔ نمونهٔ دو' });
    assert.equal(ledgerRow().name, 'هزینهٔ نمونهٔ دو');
    assert.equal(db.saveChartAccountEntry({ id: item.id, active: false }).active, 0);
    assert.equal(ledgerRow().active, 0);
    assert.equal(db.saveChartAccountEntry({ id: item.id, active: true }).active, 1);
    assert.equal(ledgerRow().active, 1);
    // ساختِ ناموفق چیزی به جا نمی‌گذارد.
    const count = database.prepare('SELECT COUNT(*) AS count FROM chart_accounts').get().count;
    assert.throws(() => db.saveChartAccountEntry({ create: true, parentCode: parent.code, levelCode, name: 'تکراری' }), /از قبل در کدینگ هست/);
    assert.equal(database.prepare('SELECT COUNT(*) AS count FROM chart_accounts').get().count, count);
  });
});

test('مسیر سرور: معینی که حسابِ داخلیِ دیگری به آن نگاشت شده غیرفعال نمی‌شود', () => {
  inWorkspace(() => {
    const database = db.activeWorkspaceDatabase();
    const mapped = database.prepare(`SELECT chart_account_id AS chartId FROM ledger_accounts
      WHERE chart_account_id IS NOT NULL AND active=1 AND COALESCE(source_kind,'')<>'chart-account' LIMIT 1`).get();
    if (!mapped) {
      // الگو فقط حساب خودکار ساخت؛ یک حساب داخلیِ واقعی به یک معین نگاشت می‌شود.
      const target = db.chartOverview().mapping.items.find((item) => !item.mapped && item.suggestion);
      assert.ok(target, 'حساب داخلیِ بی‌نگاشت با پیشنهاد');
      db.applyChartSuggestions();
    }
    const row = database.prepare(`SELECT chart_account_id AS chartId FROM ledger_accounts
      WHERE chart_account_id IS NOT NULL AND active=1 AND COALESCE(source_kind,'')<>'chart-account' LIMIT 1`).get();
    assert.ok(row, 'دست‌کم یک حساب داخلیِ نگاشته');
    assert.throws(() => db.saveChartAccountEntry({ id: row.chartId, active: false }), /غیرفعال نمی‌شود/);
  });
});

test.after(() => removeTempDatabase(databasePath));
