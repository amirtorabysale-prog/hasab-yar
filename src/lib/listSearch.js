// جست‌وجوی فهرست‌های بلند (کالا، اشخاص، حساب‌ها) — جدا از کامپوننت تا آزمون‌پذیر باشد.
import { normalizePersian } from '../../shared/normalize.js';

/** متنِ قابل جست‌وجو: «ي/ك» عربی، رقم فارسی، نیم‌فاصله و بزرگی حروف لاتین یکسان می‌شوند. */
export function searchText(...parts) {
  return normalizePersian(parts.filter((part) => part != null && part !== '').join(' ')).toLowerCase();
}

/** واژه‌های نرمال‌شدهٔ جست‌وجو. */
export function queryWords(needle) {
  return searchText(needle).split(' ').filter(Boolean);
}

/**
 * سازندهٔ تابع تطبیق برای یک جست‌وجو: واژه‌ها یک بار نرمال می‌شوند، نه یک بار برای هر ردیف.
 * پیش از این `matchesQuery` جست‌وجو را برای هر ردیف از نو نرمال می‌کرد و هر کلید روی ۵۰۰۰ ردیف
 * حدود ۴۰ میلی‌ثانیه می‌خورد (گزارش عملکرد، docs/projects/readiness/performance.md).
 */
export function queryMatcher(needle) {
  const words = queryWords(needle);
  return (haystack) => words.every((word) => haystack.includes(word));
}

// حافظهٔ یک‌خانه‌ای: فراخوانی‌های پشت‌سرهم با همان جست‌وجو (فیلتر یک فهرست) نرمال‌سازی را تکرار نمی‌کنند.
let lastNeedle = null;
let lastWords = [];

/** هر واژهٔ جست‌وجو باید جایی در متن باشد؛ ترتیب مهم نیست («سفید کیسه» = «کیسه سفید»). */
export function matchesQuery(haystack, needle) {
  if (needle !== lastNeedle) { lastWords = queryWords(needle); lastNeedle = needle; }
  return lastWords.every((word) => haystack.includes(word));
}
