// هزینهٔ DNA مالی با شمار ردیف‌ها قالب‌ساز تاریخ نمی‌سازد.
//
// ۲۵ آبان ۱۴۰۵: `/api/financial-dna` روی دفتر واردشده از بکاپ پارسیان ۴۱۴ میلی‌ثانیه بود.
// دو ریشه داشت: نبود نمایه روی `reverses_entry_id` (test/journal-reversal-index.test.js) و
// ساختن یک `Intl.DateTimeFormat` تازه برای هر ردیف در `tehranParts` و `persianParts`
// (۵۰۸ ردیف، ۱۲۰ میلی‌ثانیه). همان ریشه‌ای که در `periodForDate` اصلاح شده بود.
//
// آزمون زمان نمی‌سنجد؛ شمار ساخت قالب‌ساز را می‌شمارد، که به بار دستگاه بستگی ندارد.
// خانواده: تقویم میلادی و شمسی، DNA کل و پروفایل دسته‌ها.
// منفی: اجرای یک منطقهٔ زمانی دیگر در میان، نتیجهٔ منطقهٔ اول را عوض نمی‌کند.

import test from 'node:test';
import assert from 'node:assert/strict';
import { dnaCategoryProfiles, financialDna } from '../server/financialDna.js';

const rows = (count) => Array.from({ length: count }, (_, index) => {
  const at = new Date(Date.UTC(2025, 2, 21 + Math.floor(index / 4), 6 + (index % 4) * 3)).toISOString();
  return { amount: 1_000_000 + index * 1_000, type: index % 3 ? 'expense' : 'income', category: index % 3 ? 'اجاره' : 'فروش', source: 'voice', occurredAt: at, createdAt: at };
});

function countingFormatters(job) {
  const Original = Intl.DateTimeFormat;
  let built = 0;
  Intl.DateTimeFormat = function DateTimeFormat(...args) { built += 1; return new Original(...args); };
  Intl.DateTimeFormat.prototype = Original.prototype;
  Intl.DateTimeFormat.supportedLocalesOf = Original.supportedLocalesOf;
  try { job(); } finally { Intl.DateTimeFormat = Original; }
  return built;
}

test('DNA روی ۶۰۰ ردیف همان‌قدر قالب‌ساز می‌سازد که روی ۶۰ ردیف', () => {
  const now = new Date(Date.UTC(2025, 8, 1));
  const options = { timeZone: 'Asia/Kabul', now, months: 0, obligations: [] };
  const small = countingFormatters(() => financialDna(rows(60), options));
  const large = countingFormatters(() => financialDna(rows(600), options));
  assert.ok(large <= small, `۶۰ ردیف ${small} قالب‌ساز، ۶۰۰ ردیف ${large}`);
  assert.ok(large <= 4, `انتظار چند قالب‌ساز برای کل محاسبه بود، ${large} ساخته شد`);
});

test('پروفایل دسته‌ها هم برای هر ردیف قالب‌ساز نمی‌سازد', () => {
  const built = countingFormatters(() => dnaCategoryProfiles(rows(600), { timeZone: 'Asia/Dushanbe' }));
  assert.ok(built <= 4, `${built} قالب‌ساز برای ۶۰۰ ردیف`);
});

test('منفی: نتیجه با قالب‌ساز نگه‌داشته همان است و منطقه‌های زمانی قاطی نمی‌شوند', () => {
  const data = rows(120);
  const now = new Date(Date.UTC(2025, 8, 1));
  const first = financialDna(data, { timeZone: 'Asia/Tehran', now, months: 0, obligations: [] });
  const other = financialDna(data, { timeZone: 'America/Los_Angeles', now, months: 0, obligations: [] });
  const again = financialDna(data, { timeZone: 'Asia/Tehran', now, months: 0, obligations: [] });
  assert.deepEqual(again, first, 'اجرای دوم تهران، پس از اجرای منطقهٔ دیگر، همان نتیجهٔ اول را می‌دهد');
  assert.ok(other);
});
