export const ROLE_LABELS = {
  owner: 'مالک', manager: 'مدیر', accountant: 'حسابدار', viewer: 'فقط مشاهده',
};

const roleRank = { viewer: 0, accountant: 1, manager: 2, owner: 3 };

export function roleAllows(role, minimum) {
  return (roleRank[role] ?? -1) >= (roleRank[minimum] ?? Number.POSITIVE_INFINITY);
}

export function minimumRoleForRequest(method, path) {
  const normalizedMethod = String(method || 'GET').toUpperCase();
  const normalizedPath = String(path || '');
  // ارتقای برچسب به دسته، ساخت دسته و معین کدینگ می‌سازد و سندهای قبلی را
  // جابه‌جا می‌کند — هم‌سطح تغییر کدینگ، یعنی مدیر دفتر. دیدن پیشنهادها و
  // آمار برچسب‌ها کار حسابدار است.
  if (normalizedPath === '/topics/threshold') return ['GET', 'HEAD', 'OPTIONS'].includes(normalizedMethod) ? 'accountant' : 'manager';
  if (normalizedPath.startsWith('/topics/promotions/') && normalizedPath.endsWith('/decide')) return 'manager';
  if (normalizedPath.startsWith('/topics/')) return 'accountant';
  // چند تأییدِ هم‌جهت تا پارسر خودکار از AI یاد بگیرد، سیاست دفتر است؛ تصمیم دربارهٔ
  // تک‌تک درس‌ها هم‌سطحِ ساختن یک یادگیری، یعنی حسابدار.
  // یادگیری از سابقه: تحلیل فقط می‌خواند و پیشنهاد می‌سازد (حسابدار)؛ تأیید و برگشتش
  // حساب کدینگ را دستهٔ ثبت روزانه و قاعدهٔ دوره‌ای می‌سازد، هم‌سطح ارتقای موضوع (مدیر).
  if (normalizedPath === '/learnings/history/analyze') return 'accountant';
  if (normalizedPath === '/learnings/history/forget' || (normalizedPath.startsWith('/learnings/history/') && normalizedPath.endsWith('/decide'))) return 'manager';
  if (normalizedPath === '/ai-lessons/threshold') return ['GET', 'HEAD', 'OPTIONS'].includes(normalizedMethod) ? 'viewer' : 'manager';
  if (normalizedPath.startsWith('/collaboration/requests/') && normalizedPath.endsWith('/answer')) return 'manager';
  if (normalizedPath.startsWith('/collaboration/')) return 'accountant';
  // الگوی انتقال تعیین می‌کند هر فایل بعدی روی چه ساختاری نوشته شود؛ مثل
  // کدینگ، تغییرش کار مدیر دفتر است نه کمک‌حسابدار.
  if (normalizedPath === '/accountant-transfer/template') return 'manager';
  if (normalizedPath.startsWith('/accountant-transfer/')) return 'accountant';
  // میز کار دفتر: خروجی به عضویت‌های خود کاربر محدود است، پس نقش دفتر فعال آن را محدود نمی‌کند.
  if (normalizedPath.startsWith('/firm/')) return 'viewer';
  // پایلوت دفتر: تپش زمان فعال را هر عضوی که کار می‌کند می‌فرستد؛ زمان‌سنجی و گزارش
  // کار حسابدار است؛ پاک‌کردن یک نشست زمان‌سنجی عدد ارائه را عوض می‌کند، پس مدیر.
  if (normalizedPath === '/office-pilot/heartbeat') return 'viewer';
  if (normalizedPath.startsWith('/office-pilot/baselines/') && String(method || '').toUpperCase() === 'DELETE') return 'manager';
  if (normalizedPath.startsWith('/office-pilot/')) return 'accountant';
  // گزارش مشکل: هر عضوی، با هر نقشی، باید بتواند بگوید چه چیزی کار نکرد. صندوق و
  // تغییر وضعیت در خود مسیر به مدیر سامانه محدود است، نه به نقش دفتر.
  if (normalizedPath === '/problem-reports' || normalizedPath.startsWith('/problem-reports/')) return 'viewer';
  // بخش‌های سایت: مرز واقعی requireSystemAdmin در خود مسیر است، نه نقش دفتر فعال.
  if (normalizedPath === '/site-sections' || normalizedPath.startsWith('/site-sections/')) return 'viewer';
  // رویدادهای امنیتی و خطاهای سرور: مرز واقعی requireSystemAdmin در خود مسیر است.
  if (normalizedPath.startsWith('/security/')) return 'viewer';
  // دادهٔ خود کاربر و درخواست حذف حساب: به نقش دفتر فعال بسته نیست.
  if (normalizedPath.startsWith('/account/')) return 'viewer';
  if (normalizedPath === '/legal' || normalizedPath.startsWith('/legal/')) return 'viewer';
  if (normalizedPath.startsWith('/pilot/')) return 'manager';
  if (normalizedPath.startsWith('/operations/')) return 'manager';
  if (normalizedPath.startsWith('/commercial/admin/')) return 'owner';
  if (normalizedPath === '/commercial/status') return 'viewer';
  if (['GET', 'HEAD', 'OPTIONS'].includes(normalizedMethod)) return normalizedPath.startsWith('/backups/') ? 'manager' : 'viewer';
  // نام و بایگانی دفتر: مالکیت همان دفترِ هدف داخل تابع کنترل می‌شود، نه نقش دفتر فعال.
  if (normalizedPath.startsWith('/workspaces/')) return 'viewer';
  if (normalizedPath.startsWith('/auth/') || normalizedPath.startsWith('/alerts/') || (normalizedPath === '/workspaces' && normalizedMethod === 'POST') || normalizedPath === '/ask') return 'viewer';
  // تأیید و برگشت رویداد مالی، سند در دفتر کل می‌سازد یا معکوس می‌کند؛
  // این کار حسابدار است، نه هر کسی که می‌تواند ثبت روزانه بزند.
  if (/^\/financial-events\/[^/]+\/prior-basis$/.test(normalizedPath)) return 'manager';
  if (/^\/financial-events\/[^/]+\/(approve|reverse|reject)$/.test(normalizedPath)) return 'accountant';
  // پاسخ کاربر به پرسش خودش هم سند می‌سازد، پس رتبه‌اش همان است. تفاوتش با
  // مسیر بالا در تجربه است نه در اختیار: اینجا در محیط ساده هم باز می‌ماند.
  if (/^\/confirmations\/[^/]+\/(confirm|handover|answer)$/.test(normalizedPath)) return 'accountant';
  if (normalizedPath.startsWith('/workspace/members')) return 'owner';
  if (normalizedPath.startsWith('/accounting/periods/')) return 'owner';
  // بستن و بازگشایی سال مالی دوازده دوره را قفل یا باز می‌کند و سه سند می‌زند.
  if (normalizedPath.startsWith('/accounting/year-close/')) return 'owner';
  if (normalizedPath === '/accounting/fiscal-year') return 'owner';
  // پیشنهاد سند پایان دورهٔ انبار: سند منتظر کنترل می‌سازد، مثل الگوی سند.
  if (normalizedPath.startsWith('/accounting/inventory-close/')) return 'manager';
  // کنترل و تأیید سند کار حسابدار ارشد است، نه کمک‌حسابداری که ثبت می‌زند.
  if (/^\/accounting\/journal\/[^/]+\/approval$/.test(normalizedPath)) return 'manager';
  if (normalizedPath.startsWith('/accounting/templates')) return 'manager';
  if (normalizedPath.startsWith('/reconciliation/imports/') && normalizedPath.endsWith('/close')) return 'manager';
  // کدینگ، تفصیلی و مرکز هزینه دادهٔ پایهٔ دفترند، نه ثبت روزانه؛ تغییرشان در سطح تنظیمات است.
  if (normalizedPath.startsWith('/chart/')) return 'manager';
  // لیست حقوق هم دادهٔ شخصی پرسنل است و هم سندِ چندمیلیونی می‌سازد.
  if (normalizedPath.startsWith('/payroll')) return 'manager';
  // آستانهٔ ثبت خودکار، سیاست دفتر است نه تنظیم شخصی؛ تغییرش در سطح مدیر دفتر.
  if (normalizedPath === '/automation-policy' || normalizedPath === '/automation-policy/understanding') return 'manager';
  // ورود کدینگ و ماندهٔ افتتاحیه ساختار دفتر را عوض می‌کند؛ الگوی خالی برای همه.
  if (normalizedPath === '/import/template') return 'viewer';
  if (normalizedPath.startsWith('/import/')) return 'manager';
  if (normalizedPath.startsWith('/tax/rates')) return 'manager';
  // طلب استرداد مانده‌ها را میان سه حساب مالیاتی جابه‌جا می‌کند؛ هم‌سطح رابط.
  if (normalizedPath === '/tax/vat-refund-claim') return 'manager';
  // منبع قانونی، دادهٔ پایهٔ دفتر است نه ثبت روزانه؛ ورود و انتشارش کار مدیر است.
  if (normalizedPath.startsWith('/tax-knowledge/')) return 'manager';
  if (normalizedPath.startsWith('/tax-assistant/sources') && !['GET', 'HEAD', 'OPTIONS'].includes(normalizedMethod)) return 'manager';
  if (normalizedPath.startsWith('/tax-assistant/questions/') && normalizedPath.endsWith('/resolve')) return 'manager';
  if (normalizedPath.startsWith('/tax-assistant/')) return 'viewer';
  if (normalizedPath === '/backups/restore' || normalizedPath === '/backups/preview') return 'owner';
  if (normalizedPath.startsWith('/backups/')) return 'manager';
  // تنخواه پول را میان حساب‌های خود شرکت جابه‌جا می‌کند؛ هم‌سطحِ انتقال بین حساب‌ها.
  if (normalizedPath === '/settings' || normalizedPath.startsWith('/accounts') || normalizedPath.startsWith('/petty-cash')) return 'manager';
  return 'accountant';
}
