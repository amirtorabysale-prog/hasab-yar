// جست‌وجوی فهرست‌های بلند (کالا، اشخاص، حساب‌ها) — جدا از کامپوننت تا آزمون‌پذیر باشد.
import { normalizePersian } from '../../shared/normalize.js';

/** متنِ قابل جست‌وجو: «ي/ك» عربی، رقم فارسی، نیم‌فاصله و بزرگی حروف لاتین یکسان می‌شوند. */
export function searchText(...parts) {
  return normalizePersian(parts.filter((part) => part != null && part !== '').join(' ')).toLowerCase();
}

/** هر واژهٔ جست‌وجو باید جایی در متن باشد؛ ترتیب مهم نیست («سفید کیسه» = «کیسه سفید»). */
export function matchesQuery(haystack, needle) {
  const words = searchText(needle).split(' ').filter(Boolean);
  return words.every((word) => haystack.includes(word));
}
