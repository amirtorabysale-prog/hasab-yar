import test from 'node:test';
import assert from 'node:assert/strict';
import { tempDatabase } from './helpers/tempPath.js';

/**
 * فهم رویداد: نامی که دو طرف حساب با همان نام کانونی دارد، یکتا نیست.
 *
 * آزمون زندهٔ ۱۲ آبان ۱۴۰۵ (A007): ثبتِ غلطِ قبلی «زرلیف آریا»ی تکراری ساخته بود و طرف
 * اصلی «شرکت محترم زرليف آريا» طلب باز داشت. تطبیقِ دقیق تکراری را برگزید و دریافت
 * درآمد شد. نام‌ها ساختگی‌اند.
 */
process.env.DATABASE_PATH = tempDatabase('resolve-same-name');
const { db } = await import('../server/db/core.js');
const { ensureCounterpartyIdentitySchema } = await import('../server/counterparties.js');
const { resolveUnderstanding } = await import('../server/understandingResolve.js');

const add = (id, name, createdAt) => db.prepare('INSERT INTO contacts (id,name,created_at) VALUES (?,?,?)').run(id, name, createdAt);
const resolve = (name) => resolveUnderstanding({ counterparties: [{ id: 'c1', name }], movements: [] }).counterparties.c1;

add('k-original', 'شرکت محترم زرین‌کار آریا', '2026-01-01 00:00:00');
add('k-duplicate', 'زرین‌کار آریا', '2026-11-03 00:00:00');
add('k-alone', 'نوین پخش', '2026-01-01 00:00:00');
ensureCounterpartyIdentitySchema(db);

test('هم‌نامِ دقیق با هم‌نامِ کانونیِ دیگر: «شبیه» است و قدیمی‌تر (اصلی) اول می‌آید', () => {
  for (const name of ['زرین‌کار آریا', 'شرکت زرین‌کار آریا', 'شرکت محترم زرین‌کار آریا']) {
    const resolved = resolve(name);
    assert.equal(resolved.status, 'similar', name);
    assert.equal(resolved.contactId, null, name);
    assert.deepEqual(resolved.candidates.map((item) => item.id), ['k-original', 'k-duplicate'], name);
  }
});

test('منفی: نامِ یکتا همان «exact» می‌ماند و نام ناشناخته «new»', () => {
  assert.equal(resolve('نوین پخش').status, 'exact');
  assert.equal(resolve('نوین پخش').contactId, 'k-alone');
  assert.equal(resolve('پارس‌نو').status, 'new');
});

// نام کوتاه (آزمون زندهٔ ۱۲ آبان ۱۴۰۵: A010، A011، A087، A093): همهٔ واژه‌های گفته‌شده، واژه به واژه.
add('k-majir', 'شرکت صنایع نساجی و الیاف پوشش ماهان', '2026-01-02 00:00:00');
add('k-majir-driver', 'هادی ماهانی (راننده)', '2026-01-02 00:00:00');
add('k-omid', 'شرکت امید گستر سپیدان', '2026-01-02 00:00:00');
add('k-negin-1', 'فروشگاه نگار کویر', '2026-01-02 00:00:00');
add('k-negin-2', 'فروشگاه مواد پلاستیک نگار', '2026-01-03 00:00:00');
add('k-negin-3', 'شرکت محترم صنایع نساجی نگار رز', '2026-01-04 00:00:00');
add('k-mellat-shop', 'فروشگاه ملت', '2026-01-02 00:00:00');
ensureCounterpartyIdentitySchema(db);
// ماندهٔ دفتر برای «نگار رز» (جدیدتر، ولی مانده‌دار).
db.exec('PRAGMA foreign_keys=OFF');
db.prepare("INSERT INTO ledger_accounts (id,code,name,type,normal_side,source_kind,source_key) VALUES ('L-negin','1030999','طلب نگار رز','asset','debit','customer-receivable','k-negin-3')").run();
db.prepare("INSERT INTO journal_lines (id,entry_id,account_id,debit,credit) VALUES ('jl-negin','je-x','L-negin',5000000,0)").run();
db.exec('PRAGMA foreign_keys=ON');

test('نام کوتاه: طرف حسابی که همهٔ واژه‌ها را دارد «شبیه» است و پرسیده می‌شود', () => {
  for (const [name, ids] of [
    ['ماهان', ['k-majir']],
    ['امید گستر', ['k-omid']],
    ['سپیدان', ['k-omid']],
    ['امید گستر سپیدان', ['k-omid']],
    ['نگار رز', ['k-negin-3']],
  ]) {
    const resolved = resolve(name);
    assert.equal(resolved.status, 'similar', name);
    assert.equal(resolved.contactId, null, name);
    assert.deepEqual(resolved.candidates.map((item) => item.id), ids, name);
  }
});

test('نام کوتاه: چند نامزد، مانده‌دار اول؛ واژهٔ ناقص و نام بانک جور نمی‌شوند', () => {
  assert.deepEqual(resolve('نگار').candidates.map((item) => item.id), ['k-negin-3', 'k-negin-1', 'k-negin-2']);
  assert.ok(!resolve('ماهان').candidates.some((item) => item.id === 'k-majir-driver'), '«ماهان» با «ماهانی» جور نیست');
  assert.equal(resolve('امید سپید').status, 'new', 'واژهٔ ناقص');
  assert.equal(resolve('گستر پارس').status, 'new', 'یک واژه نیست');
  const bank = resolveUnderstanding({ counterparties: [{ id: 'c1', name: 'ملت', role: 'bank' }], movements: [] }).counterparties.c1;
  assert.equal(bank.status, 'new', 'بانکِ ما با «فروشگاه ملت» جور نمی‌شود');
});

test('نامزدِ «شبیه» ماندهٔ خالصِ دفترش را همراه دارد', () => {
  assert.equal(resolve('نگار رز').candidateBalance, 5_000_000);
  assert.equal(resolve('ماهان').candidateBalance, 0);
});
