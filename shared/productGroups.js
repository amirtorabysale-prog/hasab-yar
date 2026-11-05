import { normalizePersian } from './normalize.js';

/**
 * دسته‌بندیِ نمایشیِ کالاها — فقط برای پیدا کردن، بی‌هیچ اثری روی سند و حساب.
 *
 * بکاپ پارسیان ۱۳۰۲ کالا آورد («آينه …»، «براکت …»، «قاب …») و کاربر خواست هم‌دسته‌ها کنار هم
 * باشند (۱۴ آبان ۱۴۰۵). اول گروهی که خودِ پارسیان دارد (`tbl_GoodsGroup`، ستون `group_name`)؛
 * کالای بی‌گروه از واژهٔ اولِ نامش دسته می‌گیرد، فقط اگر دست‌کم `MIN_NAME_GROUP` کالا همان واژه
 * را دارند — تک‌ها و دوتایی‌ها در «سایر» می‌مانند تا فهرست دسته‌ها از خود کالاها شلوغ‌تر نشود.
 */
export const MIN_NAME_GROUP = 3;
export const OTHER_GROUP = 'سایر';

/** واژهٔ اولِ فارسیِ نام، یکسان‌شده: «آينه بغل» → «آینه». عدد، لاتین و پرانتز واژه نیستند. */
export function nameGroupWord(name) {
  const text = normalizePersian(String(name || '')).replace(/\([^)]*\)/g, ' ').replace(/[^؀-ۿ\s]/g, ' ');
  const word = text.split(/\s+/).find((part) => /^[ء-يپچژکگی]{2,}$/.test(part));
  return word || '';
}

// «آینه» و «اینه» یک واژه‌اند (هر دو املا در بکاپ هست): کلید بی‌«آ»، نمایش با املای رایج‌تر.
const wordKey = (word) => word.replace(/^آ/, 'ا');

/**
 * [{ name, source: 'parsian'|'name'|'other', items }]، پرکالاترین اول و «سایر» آخر.
 * هر کالا دقیقاً در یک دسته است.
 */
export function groupProducts(products = []) {
  const byWord = new Map();
  const spellings = new Map();
  for (const product of products) {
    if (String(product.groupName || '').trim()) continue;
    const word = nameGroupWord(product.name);
    if (!word) continue;
    const key = wordKey(word);
    byWord.set(key, (byWord.get(key) || 0) + 1);
    const forms = spellings.get(key) || new Map();
    forms.set(word, (forms.get(word) || 0) + 1);
    spellings.set(key, forms);
  }
  // املای نمایشی: رایج‌ترین؛ در تساوی، شکلِ با «آ».
  const display = (key) => [...spellings.get(key).entries()].sort((a, b) => b[1] - a[1] || (b[0].startsWith('آ') ? 1 : 0) - (a[0].startsWith('آ') ? 1 : 0))[0][0];
  const groups = new Map();
  const add = (name, source, product) => {
    if (!groups.has(name)) groups.set(name, { name, source, items: [] });
    groups.get(name).items.push(product);
  };
  for (const product of products) {
    const own = normalizePersian(String(product.groupName || '')).trim();
    if (own) { add(own, 'parsian', product); continue; }
    const key = wordKey(nameGroupWord(product.name));
    if (key && byWord.get(key) >= MIN_NAME_GROUP) add(display(key), 'name', product);
    else add(OTHER_GROUP, 'other', product);
  }
  const other = groups.get(OTHER_GROUP);
  groups.delete(OTHER_GROUP);
  const sorted = [...groups.values()].sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name, 'fa'));
  return other ? [...sorted, other] : sorted;
}
