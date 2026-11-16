import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { toPersianDigits } from '../../lib/format.js';

// دفتر رویدادهای امنیتی و صندوق خطاهای سرور (تنظیمات › رویدادهای امنیتی، فقط مدیر سامانه)
// و سابقهٔ ورود هر کاربر (تنظیمات › امنیت و ورود). داده از server/securityEvents.js.

export const EVENT_LABELS = Object.freeze({
  'login-success': 'ورود موفق',
  'login-failure': 'رمز نادرست',
  'login-blocked': 'ورود قفل‌شده',
  logout: 'خروج',
  'password-changed': 'تغییر رمز',
  'password-change-failed': 'تغییر رمز ناموفق',
  'password-rehashed': 'به‌روزرسانی هش رمز',
  'session-revoked': 'بستن نشست',
  'sessions-revoked-others': 'بستن نشست‌های دیگر',
  'workspace-forbidden': 'تلاش برای دفتر دیگر',
  'role-forbidden': 'نقش ناکافی',
  'csrf-rejected': 'نشست امنیتی نامعتبر',
  'origin-rejected': 'مبدأ نامعتبر',
  'rate-limited': 'سقف درخواست',
  'ai-budget-exceeded': 'سقف AI',
  'input-rejected': 'ساختار درخواست نامعتبر',
  'member-added': 'افزودن یا دعوت عضو',
  'invitation-accepted': 'پذیرش دعوت دفتر',
  'invitation-declined': 'رد دعوت دفتر',
  'workspace-creation-changed': 'تغییر اجازهٔ ساخت دفتر',
  'member-updated': 'تغییر نقش عضو',
  'member-removed': 'حذف عضو',
  'workspace-created': 'ساخت دفتر',
  'workspace-archived': 'بایگانی دفتر',
  'workspace-restored': 'بازگرداندن دفتر',
  'backup-exported': 'خروجی پشتیبان',
  'backup-restored': 'بازیابی پشتیبان',
  'data-exported': 'دانلود دادهٔ خود',
  'account-deletion-requested': 'درخواست حذف حساب',
  'account-deletion-cancelled': 'لغو درخواست حذف',
  'account-deletion-rejected': 'رد درخواست حذف',
  'account-deleted': 'حذف حساب',
});

// رویدادهایی که باید به چشم بیایند؛ بقیه کار عادی‌اند.
const ALERT_TYPES = new Set(['login-blocked', 'workspace-forbidden', 'csrf-rejected', 'origin-rejected', 'input-rejected', 'rate-limited', 'ai-budget-exceeded', 'backup-restored']);

const when = (iso) => {
  try { return new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso)); }
  catch { return ''; }
};

function describe(item) {
  const detail = item.detail || {};
  if (item.type === 'workspace-forbidden') return `دفتر خواسته‌شده: ${detail.requested || '—'}`;
  if (item.type === 'role-forbidden') return `نقش ${detail.role || '—'}، لازم ${detail.required || '—'} · ${detail.path || ''}`;
  if (item.type === 'rate-limited' || item.type === 'ai-budget-exceeded') return [detail.scope, detail.kind, detail.path].filter(Boolean).join(' · ');
  if (item.type === 'input-rejected' || item.type === 'csrf-rejected' || item.type === 'origin-rejected') return [detail.code, detail.path].filter(Boolean).join(' · ');
  if (item.type.startsWith('member-')) return [detail.username, detail.role].filter(Boolean).join(' · ');
  if (item.type === 'login-failure') return detail.knownUser ? 'نام کاربری موجود' : 'نام کاربری ناموجود';
  if (item.type === 'login-success' && detail.knownDevice) return 'دستگاه شناخته‌شده';
  return '';
}

const cell = 'px-3 py-2 align-top';
const head = 'px-3 py-2 text-right text-xs font-bold text-muted';

export function SecurityLogPanel({ notify }) {
  const [type, setType] = useState('');
  const [events, setEvents] = useState(null);
  const [errors, setErrors] = useState(null);
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(() => {
    setFailure('');
    Promise.all([api.securityEvents({ type }), api.serverErrors()])
      .then(([eventResult, errorResult]) => { setEvents(eventResult.items || []); setErrors(errorResult.items || []); })
      .catch((error) => setFailure(error.message || 'خواندن رویدادها ممکن نشد.'));
  }, [type]);
  useEffect(() => { load(); }, [load]);

  const resolve = async (fingerprint) => {
    setBusy(fingerprint);
    try { await api.resolveServerError(fingerprint); setErrors((current) => current.filter((item) => item.fingerprint !== fingerprint)); notify('خطا بسته شد؛ اگر دوباره رخ دهد برمی‌گردد.'); }
    catch (error) { notify(error.message); }
    finally { setBusy(''); }
  };

  return <section aria-labelledby="security-log-title" className="mx-auto mt-2 w-full max-w-[960px] px-4">
    <h2 id="security-log-title" className="text-lg font-extrabold">خطاهای سرور
      {errors ? <span className="numbers mr-2 rounded-full bg-paper px-2 py-0.5 text-xs font-bold text-muted">{toPersianDigits(errors.length)} باز</span> : null}
    </h2>
    {failure ? <p role="alert" className="mt-3 rounded-lg border border-expense/40 bg-expense/10 px-3 py-2 text-sm font-bold text-expense">{failure}</p> : null}
    {errors && !errors.length ? <p className="mt-2 text-sm text-muted">خطای بازی نیست.</p> : null}
    {errors?.length ? <div className="mt-2 overflow-x-auto border-y border-line"><table className="w-full min-w-[640px] text-[13px]">
      <thead><tr className="border-b border-line"><th className={head}>آخرین بار</th><th className={head}>تعداد</th><th className={head}>مسیر</th><th className={head}>خطا</th><th className={head}>شناسهٔ درخواست</th><th className={head}><span className="sr-only">عملیات</span></th></tr></thead>
      <tbody>{errors.map((item) => <tr key={item.fingerprint} className="border-b border-line last:border-0">
        <td className={`${cell} numbers whitespace-nowrap`}>{when(item.lastAt)}</td>
        <td className={`${cell} numbers`}>{toPersianDigits(item.count)}</td>
        <td className={`${cell} font-mono text-xs`} dir="ltr">{item.method} {item.route}</td>
        <td className={cell}><span className="font-mono text-xs" dir="ltr">{item.code}</span><p className="mt-0.5 break-all text-xs text-muted" dir="ltr">{item.message}</p></td>
        <td className={`${cell} font-mono text-xs`} dir="ltr">{item.lastRequestId || '—'}</td>
        <td className={cell}><button disabled={busy === item.fingerprint} onClick={() => resolve(item.fingerprint)} className="tap rounded-md border border-line px-3 text-xs font-bold disabled:opacity-40">بستن</button></td>
      </tr>)}</tbody>
    </table></div> : null}

    <div className="mt-8 flex flex-wrap items-end justify-between gap-3">
      <h2 className="text-lg font-extrabold">رویدادهای امنیتی</h2>
      <label className="text-xs text-muted">نوع
        <select value={type} onChange={(event) => setType(event.target.value)} className="tap mr-2 rounded-md border border-line bg-surface px-2 text-[13px] text-ink">
          <option value="">همه</option>
          {Object.entries(EVENT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
    </div>
    {!events && !failure ? <p className="mt-3 text-sm text-muted">در حال خواندن…</p> : null}
    {events && !events.length ? <p className="mt-2 text-sm text-muted">رویدادی ثبت نشده است.</p> : null}
    {events?.length ? <div className="mt-2 overflow-x-auto border-y border-line"><table className="w-full min-w-[640px] text-[13px]">
      <thead><tr className="border-b border-line"><th className={head}>زمان</th><th className={head}>رویداد</th><th className={head}>کاربر</th><th className={head}>دفتر</th><th className={head}>جزئیات</th><th className={head}>شبکه</th></tr></thead>
      <tbody>{events.map((item) => <tr key={item.id} className="border-b border-line last:border-0">
        <td className={`${cell} numbers whitespace-nowrap`}>{when(item.at)}</td>
        <td className={`${cell} whitespace-nowrap ${ALERT_TYPES.has(item.type) ? 'font-bold text-expense' : ''}`}>{EVENT_LABELS[item.type] || item.type}</td>
        <td className={cell}>{item.username || '—'}</td>
        <td className={cell}>{item.workspaceName || '—'}</td>
        <td className={`${cell} text-xs text-muted`}>{describe(item)}</td>
        <td className={`${cell} font-mono text-xs text-muted`} dir="ltr" title="اثرانگشت یک‌طرفهٔ شبکه؛ IP خام ذخیره نمی‌شود">{item.network || '—'}</td>
      </tr>)}</tbody>
    </table></div> : null}
    <p className="mt-3 text-xs leading-6 text-muted">رویدادها ۱۸۰ روز و خطاها ۳۰ روز نگه داشته می‌شوند. رمز، توکن و IP خام ذخیره نمی‌شود؛ ستون شبکه اثرانگشت یک‌طرفه است.</p>
  </section>;
}

/** سابقهٔ ورود خود کاربر، زیر نشست‌های فعال. */
export function LoginHistoryPanel() {
  const [items, setItems] = useState(null);
  useEffect(() => {
    let cancelled = false;
    api.myLoginHistory().then((result) => { if (!cancelled) setItems(result.items || []); }).catch(() => { if (!cancelled) setItems([]); });
    return () => { cancelled = true; };
  }, []);
  if (!items?.length) return null;
  return <section className="mx-auto mt-5 max-w-[760px] px-4"><div className="rounded-xl border border-line bg-surface p-4">
    <h2 className="font-extrabold">سابقهٔ ورود</h2>
    <table className="mt-3 w-full text-[13px]"><tbody>{items.slice(0, 15).map((item) => <tr key={item.id} className="border-b border-line last:border-0">
      <td className="numbers whitespace-nowrap py-2">{when(item.at)}</td>
      <td className={`py-2 ${item.type === 'login-failure' || item.type === 'login-blocked' ? 'font-bold text-expense' : ''}`}>{EVENT_LABELS[item.type] || item.type}</td>
      <td className="py-2 font-mono text-xs text-muted" dir="ltr">{item.network || ''}</td>
    </tr>)}</tbody></table>
    <p className="mt-2 text-xs leading-6 text-muted">اگر ورودی را نمی‌شناسی، «بستن همهٔ دستگاه‌های دیگر» را بزن و رمز را عوض کن.</p>
  </div></section>;
}
