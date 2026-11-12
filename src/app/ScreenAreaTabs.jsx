import { toPersianDigits } from '../lib/format.js';
import { screenAreaOf, screenAreaTabs } from './menu.js';

/**
 * نوار زبانه‌ای که زبانه‌هایش در صفحه‌های جدا هستند («صف حسابدار»، «ورود و تحویل داده»).
 *
 * هر زبانه با `navigate` به صفحه و بخش خودش می‌رود، پس نشانی، «بازگشت» مرورگر و مجوز هر
 * صفحه همان است که بود. زبانه‌ای که کاربر صفحه‌اش را ندارد دیده نمی‌شود؛ نواری که فقط یک
 * زبانه برایش بماند نشان داده نمی‌شود، چون چیزی برای انتخاب ندارد.
 */
export function ScreenAreaTabs({ area, screen, section = '', allowed = [], navigate, badges = {}, standalone = false }) {
  const tabs = screenAreaTabs(area, allowed);
  if (tabs.length < 2) return null;
  const active = screenAreaOf(screen, section)?.tab;
  const nav = <nav aria-label={`بخش‌های ${area === 'review' ? 'صف حسابدار' : 'ورود و تحویل داده'}`} className="section-navigation">
    {tabs.map(([key, target, part, label]) => <button key={key} type="button" aria-current={active === key ? 'page' : undefined} onClick={() => navigate(target, part)}>
      {label}{badges[key] > 0 && <span className="numbers mr-1.5 rounded-full bg-expense/10 px-1.5 text-xs text-expense">{toPersianDigits(badges[key])}</span>}
    </button>)}
  </nav>;
  return standalone ? <div className="mx-auto w-full max-w-[1240px] px-4 pt-5">{nav}</div> : nav;
}

export default ScreenAreaTabs;
