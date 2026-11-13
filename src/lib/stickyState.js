import { useCallback, useEffect, useRef, useState } from 'react';
import { currentWorkspaceId } from './api.js';

/**
 * جست‌وجو و فیلترِ یک فهرست که با باز کردن یک ردیف، رفتن به صفحهٔ دیگر یا تازه کردن صفحه پاک نشود.
 *
 * گزارش کاربر (۲۲ آبان ۱۴۰۵): در اشخاص فیلتر می‌گذاشت، یک شخص را باز می‌کرد و با «برگشت» فیلترها
 * پاک شده بود. ریشه این بود که فهرست و کارت جای هم نشان داده می‌شوند و با باز شدن کارت، حالت فهرست
 * از بین می‌رفت؛ رفتن به صفحهٔ دیگر از منو هم همین را می‌کرد. حالا مقدار بیرون از کامپوننت، در
 * sessionStorage همین زبانه و جدا برای هر دفتر نگه داشته می‌شود: زبانهٔ تازه یا بستن مرورگر از صفر
 * شروع می‌کند، و فیلتر دفتر «الف» روی دفتر «ب» نمی‌نشیند.
 *
 * `key` نام پایدار فهرست است (مثلاً 'people.query'). مقدار باید JSON‌پذیر باشد.
 */
const PREFIX = 'hesab-yar-list';
const storageKey = (key) => `${PREFIX}:${currentWorkspaceId() || 'default'}:${key}`;

export function readSticky(key, initial) {
  try {
    const raw = sessionStorage.getItem(storageKey(key));
    return raw == null ? initial : JSON.parse(raw);
  } catch { return initial; }
}

export function useStickyState(key, initial) {
  const scoped = storageKey(key);
  const [entry, setEntry] = useState(() => ({ scoped, value: readSticky(key, initial) }));
  // دفتر عوض شد: مقدار همان دفتر خوانده می‌شود، نه مقدار دفتر قبلی.
  const value = entry.scoped === scoped ? entry.value : readSticky(key, initial);
  useEffect(() => {
    if (entry.scoped !== scoped) setEntry({ scoped, value: readSticky(key, initial) });
  }, [scoped]); // eslint-disable-line react-hooks/exhaustive-deps
  const setValue = useCallback((next) => {
    setEntry((current) => {
      const base = current.scoped === scoped ? current.value : readSticky(key, initial);
      const resolved = typeof next === 'function' ? next(base) : next;
      try {
        // فقط مقدار پیش‌فرض پاک می‌شود؛ «همه» ('') وقتی پیش‌فرض «باز» است، خودش انتخاب است و باید بماند.
        if (resolved === initial) sessionStorage.removeItem(scoped);
        else sessionStorage.setItem(scoped, JSON.stringify(resolved));
      } catch { /* حالت خصوصی یا سهمیهٔ پر: فیلتر فقط تا بسته شدن فهرست می‌ماند */ }
      return { scoped, value: resolved };
    });
  }, [scoped, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return [value, setValue];
}

/**
 * جای اسکرول فهرست وقتی یک ردیف جای فهرست باز می‌شود (کارت شخص، کارت بانک): با «برگشت» همان‌جا
 * برمی‌گردد که حسابدار بود، نه بالای فهرستی با صدها ردیف. `open(item)` جای فعلی را نگه می‌دارد و
 * `back()` پس از نشستن دوبارهٔ فهرست به همان‌جا می‌برد.
 */
export function useListReturn(setOpened) {
  const scroll = useRef(0);
  const open = useCallback((item) => { scroll.current = window.scrollY; setOpened(item); }, [setOpened]);
  const back = useCallback(() => {
    setOpened(null);
    const top = scroll.current;
    requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo({ top, behavior: 'instant' })));
  }, [setOpened]);
  return { open, back };
}
