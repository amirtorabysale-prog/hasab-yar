// زبانهٔ فعال هر نوار زبانه (`.section-navigation`) همیشه دیده می‌شود.
//
// نوار زبانه افقی اسکرول می‌خورد و نوار اسکرولش پنهان است (styles.css). وقتی زبانه‌ها از
// پهنای نوار بیشتر بودند و زبانهٔ فعال بیرون از دید بود، صفحه بی هیچ زبانهٔ فعالی دیده
// می‌شد: «تنظیمات › رویدادهای امنیتی» برای مدیر سامانه (نه زبانه در نوار ۷۶۰ پیکسلی)،
// دیده‌شده روی سایت در ۲۵ آبان ۱۴۰۵. همین برای هر نوار دیگر در صفحهٔ باریک یا گوشی هم
// پیش می‌آید، پس یک‌جا و برای همه حل می‌شود، نه در هر صفحه جدا.
//
// هر نوار زبانهٔ فعالش را با `aria-current` نشان می‌دهد. فقط همان نوار افقی جابه‌جا
// می‌شود (`scrollLeft`)، نه خود صفحه؛ `scrollIntoView` صفحه را هم عمودی می‌برد.

/**
 * `scrollLeft` تازهٔ نوار تا آیتم کامل دیده شود. مختصات از `getBoundingClientRect` است،
 * پس در راست‌به‌چپ (که `scrollLeft` منفی می‌شود) هم همین جمع درست است.
 */
export function scrollLeftToReveal({ navLeft, navRight, itemLeft, itemRight, scrollLeft, margin = 12 }) {
  if (itemLeft < navLeft) return scrollLeft + (itemLeft - navLeft) - margin;
  if (itemRight > navRight) return scrollLeft + (itemRight - navRight) + margin;
  return scrollLeft;
}

function reveal(nav) {
  const item = nav.querySelector('[aria-current]:not([aria-current="false"])');
  if (!item || nav.scrollWidth <= nav.clientWidth) return;
  const bar = nav.getBoundingClientRect();
  const box = item.getBoundingClientRect();
  const next = scrollLeftToReveal({ navLeft: bar.left, navRight: bar.right, itemLeft: box.left, itemRight: box.right, scrollLeft: nav.scrollLeft });
  if (next !== nav.scrollLeft) nav.scrollLeft = next;
}

/** یک بار در شروع برنامه: هر نواری که ساخته می‌شود یا زبانهٔ فعالش عوض می‌شود. */
export function installActiveTabReveal(root = document) {
  if (typeof MutationObserver === 'undefined') return () => {};
  let scheduled = false;
  const run = () => { scheduled = false; for (const nav of root.querySelectorAll('.section-navigation')) reveal(nav); };
  const schedule = () => { if (!scheduled) { scheduled = true; requestAnimationFrame(run); } };
  const observer = new MutationObserver((records) => {
    if (records.some((record) => record.type === 'childList' || record.target.closest?.('.section-navigation'))) schedule();
  });
  observer.observe(root.body || root, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-current'] });
  window.addEventListener('resize', schedule);
  schedule();
  return () => { observer.disconnect(); window.removeEventListener('resize', schedule); };
}
