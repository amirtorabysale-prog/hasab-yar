import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { toPersianDigits } from '../../lib/format.js';

// روشن و خاموش‌کردن موقت بخش‌های سایت، فقط برای مدیر سامانه (تنظیمات › بخش‌های سایت).

const when = (iso) => {
  try { return new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)); }
  catch { return ''; }
};

export function SiteSectionsPanel({ notify }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    let cancelled = false;
    api.siteSections().then((result) => { if (!cancelled) setItems(result.items || []); })
      .catch((failure) => { if (!cancelled) setError(failure.message || 'خواندن بخش‌ها ممکن نشد.'); });
    return () => { cancelled = true; };
  }, []);

  const toggle = async (item) => {
    setBusy(item.id);
    try {
      const result = await api.setSiteSection(item.id, !item.enabled);
      setItems((current) => current.map((entry) => (entry.id === item.id ? result.item : entry)));
      notify(result.item.enabled ? `«${item.label}» برای کاربران روشن شد.` : `«${item.label}» برای کاربران خاموش شد.`);
    } catch (failure) { notify(failure.message); }
    setBusy('');
  };

  const off = items?.filter((item) => !item.enabled).length || 0;
  return <section aria-labelledby="site-sections-title" className="mx-auto mt-2 w-full max-w-[760px] px-4">
    <h2 id="site-sections-title" className="text-lg font-extrabold">بخش‌های سایت</h2>
    <p className="mt-1 text-[13px] leading-6 text-muted">
      بخشی که خاموش شود از منوی همهٔ کاربران و همهٔ دفترها بیرون می‌رود؛ داده و تنظیماتش دست نمی‌خورد و با روشن‌کردن دوباره همان است که بود.
      شما به‌عنوان مدیر سامانه همیشه همه را می‌بینید تا بتوانید آزمایششان کنید.
    </p>
    {items ? <p className="numbers mt-2 text-[13px] font-bold">{off ? `${toPersianDigits(off)} بخش برای کاربران خاموش است.` : 'همهٔ بخش‌ها روشن‌اند.'}</p> : null}
    {error ? <p role="alert" className="mt-4 rounded-lg border border-expense/40 bg-expense/10 px-3 py-2 text-sm font-bold text-expense">{error}</p> : null}
    {!items && !error ? <p className="mt-4 text-sm text-muted">در حال خواندن…</p> : null}
    {items ? <ul className="mt-4 divide-y divide-line rounded-xl border border-line bg-surface">
      {items.map((item) => <li key={item.id} className="flex items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <p className="text-[14px] font-extrabold">{item.label}{!item.enabled ? <span className="mr-2 rounded-full bg-expense/10 px-2 py-0.5 text-xs font-bold text-expense">برای کاربران خاموش</span> : null}</p>
          <p className="mt-0.5 text-xs leading-6 text-muted">{item.audience}{item.updatedAt ? ` · آخرین تغییر ${when(item.updatedAt)}` : ''}</p>
          {item.locked ? <p className="text-xs leading-6 text-muted">خاموش‌شدنی نیست؛ بی‌آن کاربر جایی برای رفتن ندارد.</p> : null}
        </div>
        <label className="flex shrink-0 cursor-pointer items-center gap-2 text-[13px] font-bold">
          <span className={item.enabled ? 'text-income' : 'text-muted'}>{item.enabled ? 'روشن' : 'خاموش'}</span>
          <input type="checkbox" role="switch" checked={item.enabled} disabled={item.locked || busy === item.id}
            onChange={() => toggle(item)} aria-label={`نمایش «${item.label}» برای کاربران`}
            className="h-6 w-6 cursor-pointer accent-[rgb(var(--c-accent))] disabled:cursor-not-allowed disabled:opacity-45" />
        </label>
      </li>)}
    </ul> : null}
  </section>;
}
