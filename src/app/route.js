/**
 * نشانی هر صفحه: `#/<صفحه>/<بخش>` — مثلاً `#/ledger/timing`.
 *
 * تا امروز صفحه فقط در حالت React بود: دکمهٔ «بازگشت» مرورگر از برنامه بیرون می‌رفت،
 * تازه‌سازی همیشه «امروز» را باز می‌کرد و هیچ صفحه‌ای پیوند نداشت که بشود برای همکار
 * فرستاد. هش (نه مسیر) تا سرور و service worker هیچ تغییری نخواهند.
 */
export function readRoute(hash = typeof window === 'undefined' ? '' : window.location.hash) {
  const [screen = '', section = ''] = String(hash || '').replace(/^#\/?/, '').split('/');
  const clean = (value) => { try { return decodeURIComponent(value).replace(/[^\w-]/g, ''); } catch { return ''; } };
  return { screen: clean(screen), section: clean(section) };
}

export function routeHash(screen, section = '') {
  return `#/${encodeURIComponent(screen)}${section ? `/${encodeURIComponent(section)}` : ''}`;
}

/** نشانی را با صفحهٔ فعلی هم‌سو می‌کند؛ `replace` برای اصلاح بی‌آنکه تاریخچه پر شود. */
export function writeRoute(screen, section = '', { replace = false } = {}) {
  if (typeof window === 'undefined') return;
  const hash = routeHash(screen, section);
  if (window.location.hash === hash) return;
  window.history[replace ? 'replaceState' : 'pushState'](null, '', hash);
}

/**
 * نشانی‌های کهنه: زبانه یا صفحه‌ای که جابه‌جا یا با جای دیگری یکی شده. پیوند ذخیره‌شده و
 * دکمهٔ «بازگشت» نباید به صفحهٔ خالی برسند.
 */
const MOVED_ROUTES = Object.freeze({
  // تراز آزمایشی فقط در گزارش‌های حسابداری است.
  'accounting/trial': ['accounting-reports', ''],
  // تعریف و ویرایش بانک و صندوق در کارت حساب است.
  'settings/accounts': ['ledger', 'cards-banks'],
  // «ابزارها» پخش شد: رسید در تراکنش‌ها، پرسش در گزارش، بستن صندوق در بانک‌ها و صندوق.
  'ledger/tools': ['ledger', 'transactions'],
  'review/automation-policy': ['review', 'policy'],
});

export function canonicalRoute(screen, section = '') {
  const moved = MOVED_ROUTES[`${screen}/${section}`];
  return moved ? { screen: moved[0], section: moved[1] } : { screen, section };
}
