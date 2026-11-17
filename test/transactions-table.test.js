import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

/**
 * برگهٔ تراکنش‌ها (پروژهٔ دیزاین، ۲۷ آبان ۱۴۰۵): کارت‌های بلند با مبلغ سبز و قرمز و برچسب قرمز
 * «در انتظار بررسی» جای خود را به جدول فشرده دادند.
 *
 * خانواده: درآمد و هزینه (هر دو خنثی)، سه حالت قفل (عادی، در انتظار بررسی، متصل به تسویه)،
 * دو حالت خالی (دفتر بی‌تراکنش، جست‌وجوی بی‌نتیجه)، و فرم اصلاح با برچسب دیدنی.
 */

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const panel = () => source('src/features/ledger/TransactionsPanel.jsx');

test('قفل تراکنش: فقط «در انتظار بررسی» و «متصل به تسویه» جلوی اصلاح و حذف را می‌گیرند', async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { transactionLock } = await vite.ssrLoadModule('/src/features/ledger/TransactionsPanel.jsx');
    assert.equal(transactionLock({ status: 'active', journalDeferred: 0 }), null);
    assert.equal(transactionLock({ status: 'active' }), null);
    assert.equal(transactionLock(null), null);
    const deferred = transactionLock({ status: 'active', journalDeferred: 1 });
    assert.equal(deferred.label, 'در انتظار بررسی');
    assert.equal(deferred.tone, ' tone-warn');
    assert.match(deferred.hint, /ماندهٔ قطعی/);
    const allocated = transactionLock({ status: 'allocated', journalDeferred: 0 });
    assert.equal(allocated.label, 'متصل به تسویه');
    assert.match(allocated.hint, /فاکتور/);
    // هر دو با هم: نزدیک‌ترین کار حسابدار (بررسی) گفته می‌شود.
    assert.equal(transactionLock({ status: 'allocated', journalDeferred: 1 }).label, 'در انتظار بررسی');
  } finally { await vite.close(); }
});

test('فهرست جدول است: تاریخ، شرح، دسته، حساب، شخص و مبلغ؛ بی‌کارت و بی‌رنگ درآمد و هزینه', () => {
  const code = panel();
  assert.match(code, /<table className="product-table/);
  assert.doesNotMatch(code, /<article/);
  for (const head of ['تاریخ', 'شرح', 'دسته', 'حساب', 'شخص']) assert.match(code, new RegExp(`>${head}</th>`), head);
  assert.match(code, /مبلغ \(\{unitLabel\(\)\}\)<\/th>/);
  // مبلغ با علامت است، نه با رنگ؛ رنگ فقط برای منفی، معوق، کمبود و اختلاف.
  assert.match(code, /<td className="numbers whitespace-nowrap px-3 text-left">\{formatSignedAmount\(item\)\}<\/td>/);
  assert.doesNotMatch(code, /text-income|text-expense|font-extrabold|font-bold|rounded-2xl|rounded-xl|active:bg-accent\/80/);
  // قفل یک واژهٔ کوچک با نقطه است و توضیحش برای صفحه‌خوان هم خوانده می‌شود.
  assert.match(code, /\{lock && <span className=\{`queue-stage shrink-0\$\{lock\.tone\}`\} title=\{lock\.hint\}>\{lock\.label\}<span className="sr-only">: \{lock\.hint\}<\/span><\/span>\}/);
  // اصلاح و حذف فقط برای تراکنش بی‌قفل، هر دو با نام.
  assert.match(code, /\{!lock && <>/);
  assert.match(code, /aria-label="اصلاح تراکنش"/);
  assert.match(code, /aria-label="حذف تراکنش"/);
  // در عرض کم، دسته و حساب و شخص زیر شرح می‌آیند، نه این‌که گم شوند.
  assert.match(code, /md:hidden">\{\[item\.category, item\.accountName, item\.contactName\]\.filter\(Boolean\)\.join\('، '\)\}/);
  assert.match(source('src/styles.css'), /\.row-icon \{ display: inline-grid;/);
});

test('فیلتر نوع داخل جعبهٔ جست‌وجوست و با برگشت می‌ماند؛ جست‌وجو چیزی را وعده نمی‌دهد که سرور نمی‌گردد', () => {
  const code = panel();
  assert.match(code, /<FacetSearch query=\{query\} onQuery=\{setQuery\}/);
  assert.match(code, /groups=\{\[\{ id: 'type', label: 'نوع', value: type, options: TYPE_OPTIONS \}\]\}/);
  assert.match(code, /const TYPE_OPTIONS = \[\['', 'همه'\], \['income', 'درآمد'\], \['expense', 'هزینه'\]\];/);
  assert.doesNotMatch(code, /<select aria-label="نوع تراکنش"/);
  assert.match(code, /useStickyState\('transactions\.query', ''\)/);
  assert.match(code, /useStickyState\('transactions\.type', ''\)/);
  // سرور در متن، یادداشت، دسته و نام شخص می‌گردد، نه در مبلغ.
  assert.doesNotMatch(code, /جست‌وجوی مبلغ/);
  const rows = source('server/db/transactions/rows.js');
  assert.match(rows, /transactions\.raw_text LIKE \? OR transactions\.note LIKE \? OR transactions\.category LIKE \? OR contacts\.name LIKE \?/);
});

test('حالت خالی: دفتر بی‌تراکنش و جست‌وجوی بی‌نتیجه دو جملهٔ جدا دارند و پیش از رسیدن پاسخ چیزی گفته نمی‌شود', () => {
  const code = panel();
  assert.match(code, /\{loaded && result\.items\.length === 0 && /);
  assert.match(code, /filtered \? 'با این جست‌وجو تراکنشی پیدا نشد\.' : 'هنوز تراکنشی ثبت نشده است\.'/);
  assert.match(code, /\{filtered && <button type="button" onClick=\{\(\) => \{ setQuery\(''\); setType\(''\); \}\}/);
});

test('فرم اصلاح: هر فیلد برچسب دیدنی دارد، پنجره نام دارد، و خطای حذف بی‌صدا نمی‌ماند', () => {
  const code = panel();
  assert.match(code, /role="dialog" aria-modal="true" aria-labelledby="transaction-edit-title"/);
  for (const label of ['مبلغ \\(\\{unitLabel\\(\\)\\}\\)', 'نوع', 'دسته', 'حساب', 'یادداشت']) assert.match(code, new RegExp(`<label className="[^"]*">${label}\\s`), label);
  assert.doesNotMatch(code, /placeholder="یادداشت"/);
  assert.match(code, /try \{ await api\.deleteTransaction\(id\); \} catch \(error\) \{ notify\(error\.message\); return; \}/);
  assert.match(code, /confirmLabel: 'حذف تراکنش', danger: true/);
});
