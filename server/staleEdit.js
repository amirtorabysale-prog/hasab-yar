/**
 * ویرایش بر پایهٔ نسخهٔ کهنه.
 *
 * تا پیش از این، اگر دو نفر یک تراکنش را هم‌زمان باز می‌کردند، هر کدام دیرتر ذخیره
 * می‌کرد روی کار دیگری می‌نوشت و هیچ‌کس خبردار نمی‌شد («آخری برنده»). حالا فرمی که
 * کل ردیف را پس می‌فرستد `updatedAt` همان نسخه‌ای را که دیده هم می‌فرستد. اگر ردیف در
 * این فاصله عوض شده باشد، ذخیره با ۴۰۹ `STALE_EDIT` رد می‌شود و هیچ چیز نوشته نمی‌شود.
 *
 * - بی `updatedAt` در بدنه (اسکریپت، آزمون، فرمی که فقط چند فیلد می‌فرستد) رفتار
 *   همان قبلی است.
 * - ردیفی که هنوز `updated_at` ندارد (هرگز ویرایش نشده) سنجیده نمی‌شود.
 * - جدول‌ها و مسیرها در `STALE_EDIT_ROUTES`. جدولی تازه وقتی اضافه می‌شود که هم ویرایشش
 *   `updated_at` را تازه کند، هم فهرستش `updatedAt` را برگرداند.
 */
export const STALE_EDIT_ROUTES = Object.freeze([
  Object.freeze({ method: 'PUT', pattern: /^\/transactions\/([^/]+)$/, table: 'transactions' }),
  // فرم ویرایش حساب (AccountEditor) کل حساب را با ماندهٔ اول دوره پس می‌فرستد. شخص، کالا و
  // تعهد در رابط فرم ویرایش کامل ندارند (شخص فقط فیلد عوض‌شده را می‌فرستد، کالا و تعهد فقط
  // ساخته می‌شوند)، پس «آخری برنده» برایشان رخ نمی‌دهد. هر وقت فرم کاملشان ساخته شد، این‌جا بیایند.
  Object.freeze({ method: 'PUT', pattern: /^\/accounts\/([^/]+)$/, table: 'accounts' }),
]);

export function staleEditTarget(method, path) {
  for (const route of STALE_EDIT_ROUTES) {
    if (route.method !== method) continue;
    const match = route.pattern.exec(path);
    if (match) return { table: route.table, id: decodeURIComponent(match[1]) };
  }
  return null;
}

export function staleEditConflict(database, { table, id }, expected) {
  if (typeof expected !== 'string' || !expected) return null;
  const row = database.prepare(`SELECT updated_at AS updatedAt FROM ${table} WHERE id=?`).get(id);
  if (!row?.updatedAt || row.updatedAt === expected) return null;
  return Object.assign(new Error('این مورد پس از باز کردنت تغییر کرده است. صفحه را تازه کن، تغییر تازه را ببین و دوباره اصلاح کن؛ چیزی ذخیره نشد.'), {
    code: 'STALE_EDIT', status: 409, details: { currentUpdatedAt: row.updatedAt, expectedUpdatedAt: expected },
  });
}
