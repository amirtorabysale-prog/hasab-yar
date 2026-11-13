import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

/**
 * فرم ثبت سند به چیدمان سپیدار و پارسیان (پروژهٔ دیزاین، ۲۲ آبان ۱۴۰۵): ردیف، حساب، شرح، تفصیلی،
 * مرکز هزینه، بدهکار، بستانکار؛ جمع و اختلاف زیر ستون‌ها؛ نام کامل حساب سطر فعال؛ و قرارداد
 * صفحه‌کلید (Tab، Enter، پیکان، Insert، Ctrl+Delete، Ctrl+D، Ctrl+Enter).
 */

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('نام کامل حساب سطر فعال: کد، نام، معین، نوع و ماهیت', async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { accountFullName } = await vite.ssrLoadModule('/src/features/accounting/AccountingPage.jsx');
    assert.equal(accountFullName({ code: '1100', name: 'صندوق نقدی', type: 'asset', normalSide: 'debit' }), '۱۱۰۰ · صندوق نقدی، دارایی، ماهیت بدهکار');
    assert.equal(accountFullName({ code: '3000', name: 'سرمایه', type: 'equity', normalSide: 'credit', chartCode: '301', chartName: 'سرمایه ثبت‌شده' }),
      '۳۰۰۰ · سرمایه، معین ۳۰۱ سرمایه ثبت‌شده، سرمایه، ماهیت بستانکار');
    assert.equal(accountFullName({ name: 'بی‌کد' }), 'بی‌کد');
    assert.equal(accountFullName(null), '');
  } finally { await vite.close(); }
});

test('چیدمان سپیدار: ستون‌ها به ترتیب، اختلاف زیر ستونی که کم دارد، و نام کامل حساب زیر جدول', () => {
  const page = source('src/features/accounting/AccountingPage.jsx');
  const grid = page.slice(page.indexOf('function JournalGridPanel('), page.indexOf('export function JournalWorklistPanel('));
  const headers = [...grid.matchAll(/<th(?: className="[^"]*")?>([^<]+)<\/th>/g)].map((match) => match[1]);
  for (const [before, after] of [['ردیف', 'حساب'], ['حساب', 'شرح'], ['شرح', 'تفصیلی'], ['تفصیلی', 'مرکز هزینه'], ['مرکز هزینه', 'بدهکار'], ['بدهکار', 'بستانکار']]) {
    assert.ok(headers.indexOf(before) >= 0 && headers.indexOf(before) < headers.indexOf(after), `${before} پیش از ${after}`);
  }
  assert.match(page, /<td colSpan=\{5\} className="text-muted">اختلاف<\/td>/);
  assert.match(page, /\{difference < 0 \? formatAmount\(-difference\) : '—'\}/);
  assert.match(page, /\{difference > 0 \? formatAmount\(difference\) : '—'\}/);
  assert.match(page, /accountFullName\(activeAccount\)/);
  // حساب با جست‌وجوی کد، نه فهرست بازشوی صدها گزینه.
  assert.match(page, /<SearchPicker className="journal-picker"[^\n]*\n[^\n]*inputProps=\{cell\(index, 'accountId'\)\}/);
});

test('قرارداد صفحه‌کلید فرم سند', () => {
  const page = source('src/features/accounting/AccountingPage.jsx');
  assert.match(page, /if \(event\.key === 'Insert'\) \{ event\.preventDefault\(\); insertRow\(index\); return; \}/);
  assert.match(page, /if \(event\.key === 'Delete' && \(event\.ctrlKey \|\| event\.metaKey\)\) \{ event\.preventDefault\(\); removeRow\(index\); return; \}/);
  assert.match(page, /if \(event\.key === 'Enter' && \(event\.ctrlKey \|\| event\.metaKey\)\) \{ event\.preventDefault\(\); submit\(\); return; \}/);
  // در فهرست بازشو پیکان مقدار را عوض می‌کند؛ جابه‌جایی سطر با پیکان فقط در خانهٔ متنی.
  assert.match(page, /\(!isSelect && event\.key === 'ArrowDown'\)/);
  assert.match(page, /if \(!isSelect && event\.key === 'ArrowUp' && index > 0\)/);
  // سند حداقل دو سطر دارد؛ حذف سطر سوم به بعد.
  assert.match(page, /const removeRow = \(index\) => \{\s*if \(rows\.length <= 2\) return;/);
  for (const key of ['Tab', 'Enter', 'Insert', 'Delete', 'D']) assert.match(page, new RegExp(`<kbd>${key}</kbd>`));
});

test('انتخاب‌گر حساب: کد و Tab انتخاب می‌کند، Ctrl+Enter به فرم می‌رسد، کد هم‌آغاز جلوتر', () => {
  const picker = source('src/components/LongList.jsx');
  assert.match(picker, /else if \(event\.key === 'Tab' && open\) \{ if \(query\.trim\(\) && rows\[active\] && !rows\[active\]\.empty\) choose\(rows\[active\]\);/);
  assert.match(picker, /event\.key === 'Enter' && !event\.ctrlKey && !event\.metaKey && open && rows\[active\]/);
  assert.match(picker, /if \(!event\.defaultPrevented\) inputProps\.onKeyDown\?\.\(event\);/);
  assert.match(picker, /hits\.filter\(\(\[, text\]\) => text\.startsWith\(needle\)\)/);
});
