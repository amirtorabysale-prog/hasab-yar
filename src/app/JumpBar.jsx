import { ArrowUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

/**
 * نوار پرش: وقتی کاربر از زبانه‌ها و سرتیترهای صفحه پایین‌تر رفت، زیر نوار بالا یک ردیف
 * کوچک می‌آید با همان زبانه‌ها و سرتیترها، تا برای رفتن از یک بخش به بخش دیگر لازم نباشد
 * تا بالای صفحه برگردد (خواستهٔ مالک محصول، آبان ۱۴۰۵).
 *
 * چیزی از صفحه نمی‌خواهد: زبانه‌ها را از اولین `.section-navigation` و سرتیترها را از `h2`ِ
 * دیده‌شدنیِ محتوا می‌خواند، پس هر صفحه‌ای که زبانه یا چند سرتیتر دارد خودش آن را می‌گیرد.
 * زدن زبانه همان دکمهٔ اصلی صفحه را می‌زند؛ مسیر، نشانی و مجوز همان است.
 *
 * فاصله‌گیری با `position: sticky` و ارتفاع صفر است؛ آمدن و رفتنش چیزی از صفحه را جابه‌جا نمی‌کند.
 */
const HEADING_LIMIT = 12;
const labelOf = (element) => (element.textContent || '').replace(/\s+/g, ' ').trim();
const visible = (element) => element.offsetParent !== null && !element.closest('.jump-bar, [role="dialog"], details:not([open])');

function collect(root) {
  const nav = [...root.querySelectorAll('.section-navigation')].find(visible) || null;
  const tabButtons = nav ? [...nav.querySelectorAll('button')] : [];
  const tabs = tabButtons.map((button) => ({ label: labelOf(button), current: button.getAttribute('aria-current') === 'page' }));
  const taken = new Set([...tabs.map((tab) => tab.label), ...[...root.querySelectorAll('h1')].map(labelOf)]);
  const pick = (selector) => {
    const seen = new Set(taken);
    const list = [];
    for (const element of root.querySelectorAll(selector)) {
      const label = labelOf(element);
      if (!visible(element) || label.length < 2 || label.length > 40 || seen.has(label)) continue;
      seen.add(label);
      list.push({ element, label });
      if (list.length === HEADING_LIMIT) break;
    }
    return list;
  };
  // سرتیتر بخش‌ها h2 است؛ صفحه‌ای که فقط یک h2 دارد (مثل موجودی: «کالاها»، «آخرین گردش‌ها») با h3 هم خوانده می‌شود.
  const sections = pick('h2');
  const headings = sections.length >= 2 ? sections : pick('h2, h3');
  return { nav, tabButtons, tabs, headings };
}

export function JumpBar({ routeKey = '' }) {
  const [view, setView] = useState({ show: false, tabs: [], headings: [], active: -1 });
  const found = useRef({ nav: null, tabButtons: [], headings: [] });
  const barRef = useRef(null);

  useEffect(() => {
    const root = document.getElementById('main-content');
    const topbar = root?.querySelector('.workspace-topbar');
    if (!root || !topbar) return undefined;
    let frame = 0;
    let timer = 0;
    const offset = () => topbar.getBoundingClientRect().bottom;

    const measure = () => {
      frame = 0;
      const { nav, headings, tabs } = found.current;
      const useful = tabs.length >= 2 || headings.length >= 2;
      // وقتی زبانه‌های خود صفحه (یا اولین سرتیتر) زیر نوار بالا رفت.
      const anchor = nav || headings[0]?.element;
      const passed = Boolean(anchor) && anchor.getBoundingClientRect().bottom < offset();
      const line = offset() + (barRef.current?.offsetHeight || 40) + 12;
      let active = -1;
      headings.forEach(({ element }, index) => { if (element.getBoundingClientRect().top <= line) active = index; });
      // ته صفحه: سرتیترهای آخر هرگز به خط بالا نمی‌رسند؛ آخرینِ دیده‌شده فعال است.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
        headings.forEach(({ element }, index) => { if (element.getBoundingClientRect().top < window.innerHeight) active = index; });
      }
      setView((current) => {
        const show = useful && passed;
        return current.show === show && current.active === active ? current : { ...current, show, active };
      });
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    const refresh = () => {
      const next = collect(root);
      found.current = next;
      setView((current) => ({ ...current, tabs: next.tabs, headings: next.headings.map(({ label }) => label) }));
      schedule();
    };
    const later = () => { window.clearTimeout(timer); timer = window.setTimeout(refresh, 150); };

    root.style.setProperty('--topbar-h', `${topbar.offsetHeight}px`);
    const resize = new ResizeObserver(() => { root.style.setProperty('--topbar-h', `${topbar.offsetHeight}px`); schedule(); });
    resize.observe(topbar);
    // صفحه‌ها تنبل بار می‌شوند و زبانه عوض می‌شود؛ تغییر محتوا دوباره خوانده می‌شود.
    const mutation = new MutationObserver(later);
    mutation.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-current', 'open', 'hidden'] });
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    refresh();
    return () => {
      cancelAnimationFrame(frame); window.clearTimeout(timer);
      resize.disconnect(); mutation.disconnect();
      window.removeEventListener('scroll', schedule); window.removeEventListener('resize', schedule);
    };
  }, [routeKey]);

  // زبانهٔ فعال یا سرتیتر فعال در دید بماند، بی‌آنکه صفحه تکان بخورد.
  useEffect(() => {
    if (!view.show) return;
    barRef.current?.querySelector('[aria-current="true"], [aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [view.active, view.show, view.tabs]);

  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const jumpTab = (index) => {
    const { nav, tabButtons } = found.current;
    tabButtons[index]?.click();
    // بخش تازه از سرِ خودش دیده شود، نه از وسط.
    requestAnimationFrame(() => nav?.scrollIntoView({ block: 'start', behavior: 'auto' }));
  };
  const jumpHeading = (index) => found.current.headings[index]?.element.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  const toTop = () => window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });

  const { show, tabs, headings, active } = view;
  return <div className="jump-bar-slot" aria-hidden={!show} inert={!show}>
    <nav ref={barRef} aria-label="پرش به بخش‌های صفحه" className={`jump-bar${show ? ' is-shown' : ''}`}>
      <div className="jump-bar-row">
        {tabs.map((tab, index) => <button key={`t${index}`} type="button" aria-current={tab.current ? 'page' : undefined} onClick={() => jumpTab(index)} className="jump-chip is-tab">{tab.label}</button>)}
        {tabs.length > 0 && headings.length > 0 && <span className="jump-divider" aria-hidden="true" />}
        {headings.map((label, index) => <button key={`h${index}`} type="button" aria-current={active === index ? 'true' : undefined} onClick={() => jumpHeading(index)} className="jump-chip">{label}</button>)}
      </div>
      <button type="button" onClick={toTop} aria-label="بالای صفحه" title="بالای صفحه" className="jump-top"><ArrowUp size={15} aria-hidden="true" /></button>
    </nav>
  </div>;
}

export default JumpBar;
