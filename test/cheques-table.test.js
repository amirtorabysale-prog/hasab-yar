import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

/**
 * برگهٔ چک‌ها (پروژهٔ دیزاین، ۲۷ آبان ۱۴۰۵): همان الگوی فهرست کار. وضعیت‌ها بالای جدول، یک سطر
 * برای هر چک، و کارها و فرمشان زیر همان سطر؛ فرم ثبت و تقویم سررسید فهرست را پایین نمی‌برند.
 *
 * خانواده: دو جهت (دریافتی، پرداختی) × وضعیت‌ها (در جریان، نزد بانک، وصول‌شده، برگشتی،
 * واگذارشده، نیازمند بررسی، ابطال)، و کارهای هر کدام.
 */

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const panel = () => source('src/features/ledger/ChequesPanel.jsx');

test('کارهای هر چک از وضعیت و جهتش درمی‌آید؛ چک بسته فقط تاریخچه دارد', async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { chequeActions } = await vite.ssrLoadModule('/src/features/ledger/ChequesPanel.jsx');
    // دریافتیِ در جریان: وصول، سپردن به بانک، واگذاری، برگشت.
    assert.deepEqual(chequeActions({ status: 'open', direction: 'receivable' }), ['clear', 'deposit', 'transfer', 'bounce', 'history']);
    // پرداختیِ در جریان: سپردن و واگذاری معنا ندارد.
    assert.deepEqual(chequeActions({ status: 'open', direction: 'payable' }), ['clear', 'bounce', 'history']);
    // نزد بانک: پس‌گرفتن هست، سپردن و واگذاری دوباره نه.
    assert.deepEqual(chequeActions({ status: 'deposited', direction: 'receivable' }), ['clear', 'withdraw', 'bounce', 'history']);
    // نیازمند بررسی: فقط تعیین تکلیف؛ هیچ سندی حدسی نمی‌خورد.
    assert.deepEqual(chequeActions({ status: 'review', direction: 'receivable' }), ['resolve', 'history']);
    assert.deepEqual(chequeActions({ status: 'review', direction: 'payable' }), ['resolve', 'history']);
    // بسته‌ها.
    for (const status of ['cleared', 'bounced', 'transferred', 'cancelled']) {
      for (const direction of ['receivable', 'payable']) assert.deepEqual(chequeActions({ status, direction }), ['history'], `${status}/${direction}`);
    }
    assert.deepEqual(chequeActions(null), ['history']);
  } finally { await vite.close(); }
});

test('فهرست جدول فهرست کار است: جهت و وضعیت با واژه، سررسید گذشته با رنگ و برای صفحه‌خوان', () => {
  const code = panel();
  assert.match(code, /<table className="queue-table/);
  assert.doesNotMatch(code, /<article|ReceiptText|text-income|font-extrabold|font-bold|rounded-xl|active:bg-accent\/80/);
  for (const head of ['نوع', 'صاحب چک', 'شماره', 'بانک', 'سررسید', 'وضعیت']) assert.match(code, new RegExp(`>${head}</th>`), head);
  assert.match(code, /\{cheque\.direction === 'receivable' \? 'دریافتی' : 'پرداختی'\}/);
  assert.match(code, /aria-expanded=\{isOpen\} aria-controls=\{detailId\}/);
  // فقط چک باز می‌تواند معوق باشد؛ وصول‌شدهٔ قدیمی قرمز نمی‌شود.
  assert.match(code, /const overdue = \['open', 'deposited'\]\.includes\(cheque\.status\) && Boolean\(cheque\.dueAt\) && Date\.parse\(cheque\.dueAt\) < Date\.now\(\);/);
  assert.match(code, /\{overdue && <span className="sr-only">، سررسید گذشته<\/span>\}/);
  // وضعیت‌ها دکمهٔ فشردنی‌اند و «نیازمند بررسی» فقط وقتی هست که چیزی دارد.
  assert.match(code, /role="group" aria-label="وضعیت چک" className="queue-stages"/);
  assert.match(code, /aria-pressed=\{status === id\}/);
  assert.match(code, /\.\.\.\(summary\.review\?\.count \? \[\['review', 'نیازمند بررسی', summary\.review\.count\]\] : \[\]\)/);
  assert.match(code, /useStickyState\('cheques\.query', ''\)/);
  assert.match(code, /useStickyState\('cheques\.status', 'open'\)/);
});

test('کارها زیر سطرند؛ برگشت تأیید می‌خواهد و کلیک دوباره فقط فرم را می‌بندد', () => {
  const code = panel();
  assert.match(code, /confirmLabel: 'ثبت برگشت چک', danger: true/);
  assert.match(code, /act\(cheque, \(\) => api\.bounceCheque\(cheque\.id\), 'چک برگشتی ثبت شد\.'\)/);
  assert.match(code, /api\.chequeAction\(cheque\.id, 'withdraw'\)/);
  assert.match(code, /if \(open\.id === cheque\.id && open\.kind === kind\) \{ setOpen\(\{ id: cheque\.id, kind: '', history: \[\] \}\); return; \}/);
  // «پاس» برای پرداختی، «وصول» برای دریافتی.
  assert.match(code, /action === 'clear' && cheque\.direction === 'payable' \? 'پاس' : ACTION_LABEL\[action\]/);
  // چهار کار با همان بار قبلی به سرور می‌روند.
  for (const call of ["onSubmit('clear', { accountId: values.accountId, occurredAt: at }", "onSubmit('deposit', { accountId: values.accountId, occurredAt: at }", "onSubmit('transfer', { contactId: values.contactId, counterpartyName: values.counterpartyName, occurredAt: at }", "onSubmit('resolve', { status: values.status, documentNumber: values.documentNumber, fiscalYear: values.fiscalYear, transferredTo: values.transferredTo, note: values.note }"]) assert.ok(code.includes(call), call);
});

test('فرم ثبت پشت یک دکمه است، هر فیلد برچسب دیدنی دارد و هشدار «بابت» می‌ماند', () => {
  const code = panel();
  assert.match(code, /aria-expanded=\{adding\} aria-controls="cheque-new"/);
  assert.match(code, /\{adding && <form id="cheque-new" onSubmit=\{submit\}/);
  for (const label of ['نوع', 'نام صاحب چک', 'مبلغ \\(\\{unitLabel\\(\\)\\}\\)', 'شمارهٔ چک', 'بانک', 'بابت']) assert.match(code, new RegExp(`<label className="block text-\\[12px\\] text-muted">${label}\\s`), label);
  assert.doesNotMatch(code, /placeholder="(نام صاحب چک|شماره چک|بانک)"/);
  // مهم‌ترین انتخاب: بابت معاملهٔ تازه یا طلب قبلی؛ اشتباهش فروش را دو بار به سود می‌برد.
  assert.match(code, /همان فروش دو بار در سود دوره می‌آید/);
  assert.match(code, /درآمد یا هزینه‌ای دوباره شناسایی نمی‌شود/);
  assert.match(code, /api\.recordCheque\(\{ \.\.\.draft, amount: Number\(draft\.amount\) \}\)/);
});

test('تقویم سررسید: معوق همیشه دیده می‌شود، جدول روزها جمع‌شدنی و ماندگار است و بریدگی گفته می‌شود', () => {
  const code = panel();
  assert.match(code, /useStickyState\('cheques\.calendar', false\)/);
  assert.match(code, /aria-expanded=\{Boolean\(open\)\} aria-controls="cheque-calendar"/);
  assert.match(code, /چک سررسیدگذشته هنوز باز است:/);
  for (const head of ['روز', 'دریافتنی', 'پرداختنی', 'خالص', 'صاحبان چک']) assert.match(code, new RegExp(`>${head}</th>`), head);
  // دریافتنی و پرداختنی خنثی‌اند؛ فقط خالصِ منفی رنگ می‌گیرد.
  assert.match(code, /\$\{day\.net < 0 \? ' text-expense' : ''\}/);
  assert.match(code, /\{days\.length > 20 && <p[^\n]*روز اول از/);
});
