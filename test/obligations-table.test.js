import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

/**
 * برگهٔ طلب و بدهی (پروژهٔ دیزاین، ۲۷ آبان ۱۴۰۵): نوار خلاصه که خودش فیلتر است، جدول به‌جای
 * کارت، و فرم با برچسب دیدنی. مسیر صدا و ثبت دست نخورده است.
 *
 * خانواده: دو جهت (طلب، بدهی)، سه حالت سند (قطعی، قطعی‌نشده، بی‌سند اولیه)، پرداخت بخشی،
 * سررسید گذشته و بی‌سررسید، فهرست خالی، و تسویهٔ کامل و بخشی.
 */

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const panel = () => source('src/features/ledger/ObligationsPanel.jsx');
const withVite = async (run) => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try { return await run(vite); } finally { await vite.close(); }
};
const PAST = '2020-01-01T00:00:00.000Z';
const FUTURE = '2999-01-01T00:00:00.000Z';

test('خلاصه: جمع ماندهٔ هر جهت جدا، با پرداخت بخشی؛ سررسید گذشته فقط شمرده می‌شود', async () => {
  await withVite(async (vite) => {
    const { obligationSummary } = await vite.ssrLoadModule('/src/features/ledger/ObligationsPanel.jsx');
    const summary = obligationSummary([
      { direction: 'receivable', amount: 10_000_000, remaining: 7_000_000, dueAt: PAST },
      { direction: 'receivable', amount: 2_000_000, dueAt: FUTURE },
      { direction: 'payable', amount: 5_000_000, remaining: 5_000_000, dueAt: PAST },
      { direction: 'payable', amount: 1_500_000 },
    ]);
    // مانده ملاک است، نه مبلغ اولیه؛ سندِ بی‌مانده با مبلغش حساب می‌شود.
    assert.equal(summary.receivable, 9_000_000);
    assert.equal(summary.payable, 6_500_000);
    assert.equal(summary.receivableCount, 2);
    assert.equal(summary.payableCount, 2);
    // طلب معوق و بدهی معوق با هم جمع نمی‌شوند؛ فقط شمارشان گفته می‌شود. بی‌سررسید معوق نیست.
    assert.equal(summary.overdueCount, 2);
    assert.equal('overdue' in summary, false);
    assert.deepEqual(obligationSummary([]), { receivable: 0, payable: 0, receivableCount: 0, payableCount: 0, overdueCount: 0 });
    assert.equal(obligationSummary([{ direction: 'receivable', amount: 'x' }]).receivable, 0);
  });
});

test('سند قطعی تسویه می‌شود؛ قطعی‌نشده و بی‌سند اولیه هر کدام دلیل خودشان را دارند', async () => {
  await withVite(async (vite) => {
    const { obligationHold } = await vite.ssrLoadModule('/src/features/ledger/ObligationsPanel.jsx');
    assert.equal(obligationHold({ journalStatus: 'posted' }), null);
    assert.equal(obligationHold({ journalStatus: 'legacy' }).label, 'بی‌سند اولیه');
    assert.match(obligationHold({ journalStatus: 'legacy' }).hint, /حسابدار/);
    assert.equal(obligationHold({ journalStatus: 'pending' }).label, 'سند قطعی نشده');
    assert.match(obligationHold({ journalStatus: 'pending' }).hint, /صف بررسی/);
    // وضعیت ناشناخته یا نبودِ وضعیت «قطعی» فرض نمی‌شود.
    assert.equal(obligationHold({}).label, 'سند قطعی نشده');
    assert.equal(obligationHold(null).label, 'سند قطعی نشده');
  });
});

test('نوار خلاصه خودش فیلتر است و با فیلتر جعبهٔ جست‌وجو یک مقدار دارند', () => {
  const code = panel();
  assert.match(code, /<div className="stat-strip" role="group" aria-label="خلاصهٔ طلب و بدهی باز">/);
  assert.match(code, /aria-pressed=\{listFilter === id\} onClick=\{\(\) => setListFilter\(listFilter === id \? '' : id\)\}/);
  assert.match(code, /<FacetSearch query=\{query\} onQuery=\{setQuery\}/);
  assert.match(code, /groups=\{\[\{ id: 'show', label: 'نمایش', value: listFilter, options: filterOptions \}\]\}/);
  assert.match(code, /\['receivable', 'طلب', counts\.receivable\], \['payable', 'بدهی', counts\.payable\], \['overdue', 'سررسید گذشته', counts\.overdue\]/);
  assert.match(code, /useStickyState\('obligations\.query', ''\)/);
  assert.match(code, /useStickyState\('obligations\.filter', ''\)/);
  assert.doesNotMatch(code, /<FilterChips |<SearchField /);
  const css = source('src/styles.css');
  assert.match(css, /\.stat-strip > button\[aria-pressed="true"\] \{/);
  assert.match(css, /\.stat-strip > button:focus-visible \{/);
});

test('فهرست جدول است: جهت با واژه گفته می‌شود نه با رنگ آیکن؛ سررسید سال دارد', () => {
  const code = panel();
  assert.match(code, /<table className="product-table/);
  assert.doesNotMatch(code, /<article|HandCoins|text-income|font-extrabold|font-bold|rounded-xl|active:bg-accent\/80/);
  for (const head of ['نوع', 'عنوان', 'شخص', 'سررسید']) assert.match(code, new RegExp(`>${head}</th>`), head);
  assert.match(code, /\{item\.direction === 'receivable' \? 'طلب' : 'بدهی'\}/);
  // سررسید گذشته تنها جای رنگ است و برای صفحه‌خوان هم گفته می‌شود.
  assert.match(code, /\$\{overdue \? 'text-expense' : 'text-muted'\}/);
  assert.match(code, /\{overdue && <span className="sr-only">، گذشته<\/span>\}/);
  assert.match(code, /const dueText = \(iso\) => new Intl\.DateTimeFormat\('fa-IR-u-ca-persian'\)\.format\(new Date\(iso\)\);/);
  // پرداخت بخشی: مانده و زیرش مبلغ اولیه.
  assert.match(code, /<span className="numbers">\{formatAmount\(openAmount\(item\)\)\}<\/span>\{item\.paidAmount > 0 && <span className="block text-\[12px\] text-muted">از <span className="numbers">\{formatAmount\(item\.amount\)\}<\/span><\/span>\}/);
});

test('تسویه: هر دو دکمه نام کامل دارند، سندِ قطعی‌نشده خاموش است، و تسویهٔ کامل تأیید می‌خواهد', () => {
  const code = panel();
  assert.match(code, /disabled=\{Boolean\(hold\)\} onClick=\{\(\) => settle\(item, true\)\} aria-label=\{`تسویهٔ بخشی از \$\{item\.title\}`\}/);
  assert.match(code, /disabled=\{Boolean\(hold\)\} onClick=\{\(\) => settle\(item\)\} aria-label=\{`تسویهٔ کامل \$\{item\.title\}`\}/);
  // تسویهٔ کامل تراکنش می‌سازد؛ در جدول فشرده یک کلیک اشتباه کافی نیست. بخشی خودش مبلغ می‌پرسد.
  assert.match(code, /if \(!partial && !await askConfirm\(/);
  assert.match(code, /numeric: true, confirmLabel: 'ثبت پرداخت'/);
});

test('فرم: برچسب دیدنی، نام درستِ کار، و مسیر صدا همان قبلی', () => {
  const code = panel();
  for (const label of ['عنوان', 'مبلغ \\(\\{unitLabel\\(\\)\\}\\)', 'نوع']) assert.match(code, new RegExp(`<label className="block text-\\[12px\\] text-muted">${label}\\s`), label);
  assert.match(code, /<option value="receivable">طلب<\/option><option value="payable">بدهی<\/option>/);
  // دکمه «ذخیره سررسید» نام داشت در حالی که طلب یا بدهی ثبت می‌کرد.
  assert.match(code, />ثبت طلب یا بدهی<\/button>/);
  assert.match(code, /notify\('طلب یا بدهی ثبت شد\.'\);/);
  assert.doesNotMatch(code, /ذخیره سررسید|سررسید ذخیره شد/);
  // صدا: همان دو دکمه، همان نام‌ها، همان سه مسیر.
  assert.match(code, /onClick=\{dictating \? finishDictation : toggleDictation\}/);
  assert.match(code, /aria-label=\{dictating \? 'پایان گفتن' : 'گفتن طلب یا بدهی'\}/);
  for (const kept of ['createPersianRecognizer(', 'createWavRecorder(', 'api.parseAudio(', "detectVoiceIntent(transcript, { context: 'obligation' })", 'withCounterpartyConfirmation(']) assert.ok(code.includes(kept), kept);
  // آنچه شنیده شد و تاریخ‌های برداشت‌شده پیش از ثبت دیده می‌شوند.
  assert.match(code, /\{heard && <blockquote/);
  assert.match(code, /\{\(draft\.occurredAt \|\| draft\.dueAt\) && <p/);
  assert.match(code, /draft\.spokenName && <p/);
});
