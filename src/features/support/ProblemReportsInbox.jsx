import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { toPersianDigits } from '../../lib/format.js';

// صندوق گزارش‌های مشکلِ همهٔ دفترها، فقط برای مدیر سامانه (تنظیمات › گزارش‌های کاربران).

const FILTERS = [
  ['open', 'باز'], ['new', 'رسیده'], ['seen', 'دیده شد'], ['in-progress', 'در دست رفع'], ['resolved', 'رفع شد'], ['wont-fix', 'رفع نمی‌شود'], ['all', 'همه'],
];
const STATUS_OPTIONS = FILTERS.filter(([id]) => !['open', 'all'].includes(id));
const when = (iso) => {
  try { return new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)); }
  catch { return iso; }
};

function ReportCard({ item, onSaved, notify }) {
  const [status, setStatus] = useState(item.status);
  const [note, setNote] = useState(item.adminNote || '');
  const [busy, setBusy] = useState(false);
  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    try { await api.updateProblemReport(item.id, { status, adminNote: note }); notify('وضعیت گزارش ذخیره شد.'); await onSaved(); }
    catch (failure) { notify(failure.message); }
    setBusy(false);
  };
  const context = item.context || {};
  return <li className="rounded-xl border border-line bg-surface p-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <p className="text-[13px] font-extrabold">{item.user?.label || '—'} <span className="font-normal text-muted">· {item.workspaceName || 'بی‌دفتر'}</span></p>
        <p className="mt-0.5 text-xs text-muted">{when(item.createdAt)} · {context.where || (item.screen ? <span dir="ltr">{item.screen}</span> : 'صفحهٔ نامعلوم')}{item.section ? ` › ${item.section}` : ''}</p>
      </div>
      <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${item.status === 'new' ? 'bg-expense/10 text-expense' : item.status === 'resolved' ? 'bg-income/10 text-income' : 'bg-paper text-muted'}`}>{item.statusLabel}</span>
    </div>
    {item.description ? <p className="mt-3 whitespace-pre-wrap text-[14px] leading-7">{item.description}</p> : null}
    {item.hasAudio ? <div className="mt-3">
      <p className="text-xs text-muted">پیام صوتی{item.audioSeconds ? ` · ${toPersianDigits(Math.round(item.audioSeconds))} ثانیه` : ''}</p>
      <audio controls preload="none" src={api.problemReportAttachmentUrl(item.id, 'audio')} className="mt-1 h-10 w-full max-w-md" aria-label={`پیام صوتی ${item.user?.label || ''}`} />
    </div> : null}
    {item.hasImage ? <a href={api.problemReportAttachmentUrl(item.id, 'image')} target="_blank" rel="noopener" className="mt-3 inline-block">
      <img src={api.problemReportAttachmentUrl(item.id, 'image')} alt={`تصویر پیوست گزارش ${item.user?.label || ''}؛ باز کردن در اندازهٔ کامل`} loading="lazy" className="max-h-48 rounded-md border border-line" />
    </a> : null}
    <details className="mt-3 text-xs">
      <summary className="cursor-pointer font-bold text-muted">اطلاعات فنی</summary>
      <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 leading-6">
        <dt className="text-muted">نسخه</dt><dd dir="ltr" className="text-left">{item.releaseSha ? item.releaseSha.slice(0, 7) : '—'}</dd>
        <dt className="text-muted">نشانی</dt><dd dir="ltr" className="break-all text-left">{context.path || '—'}</dd>
        <dt className="text-muted">پنجره</dt><dd dir="ltr" className="text-left">{context.viewport || '—'} {context.online === false ? '· offline' : ''}</dd>
        <dt className="text-muted">مرورگر</dt><dd dir="ltr" className="break-all text-left">{item.userAgent || '—'}</dd>
      </dl>
      {context.errors?.length ? <ul className="mt-2 grid gap-1">{context.errors.map((error) => <li key={`${error.at}-${error.path}`} dir="ltr" className="break-all rounded bg-paper px-2 py-1 text-left">
        {error.at?.slice(11, 19)} {error.kind} {error.method} {error.path} {error.status ?? ''} {error.code} — <span dir="rtl">{error.message}</span>
      </li>)}</ul> : <p className="mt-2 text-muted">خطایی در نشست ثبت نشده بود.</p>}
    </details>
    <form onSubmit={save} className="mt-3 grid gap-2 border-t border-line pt-3 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto] sm:items-end">
      <label className="grid gap-1 text-xs font-bold">وضعیت
        <select value={status} onChange={(event) => setStatus(event.target.value)} className="tap rounded-lg border border-line bg-paper px-2 font-normal">
          {STATUS_OPTIONS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-xs font-bold">پاسخ به گزارش‌دهنده (اختیاری)
        <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={1000} placeholder="در برگهٔ گزارش، زیر «گزارش‌های قبلی من» دیده می‌شود" className="tap rounded-lg border border-line bg-paper px-3 font-normal" />
      </label>
      <button disabled={busy} className="tap rounded-lg bg-accent px-4 text-sm font-bold text-on-fill hover:bg-accent/90 disabled:opacity-45">{busy ? 'در حال ذخیره…' : 'ذخیره'}</button>
    </form>
  </li>;
}

export function ProblemReportsInbox({ notify }) {
  const [filter, setFilter] = useState('open');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try { setData(await api.problemReports(filter)); setError(''); }
    catch (failure) { setError(failure.message || 'خواندن گزارش‌ها ممکن نشد.'); }
  }, [filter]);
  useEffect(() => { load(); }, [load]);

  const counts = data?.counts || {};
  const openCount = (counts.new || 0) + (counts.seen || 0) + (counts['in-progress'] || 0);
  return <section aria-labelledby="problem-inbox-title" className="mx-auto mt-2 w-full max-w-[760px] px-4">
    <h2 id="problem-inbox-title" className="text-lg font-extrabold">گزارش‌های مشکل کاربران</h2>
    <p className="mt-1 text-[13px] leading-6 text-muted">گزارش‌هایی که از دکمهٔ «گزارش مشکل» در همهٔ دفترها رسیده است. این بخش فقط برای مدیر سامانه دیده می‌شود.</p>
    <div role="group" aria-label="صافی وضعیت" className="mt-3 flex flex-wrap gap-1.5">
      {FILTERS.map(([id, label]) => {
        const count = id === 'open' ? openCount : id === 'all' ? null : counts[id];
        return <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}
          className={`tap rounded-full border px-3 text-[13px] font-bold ${filter === id ? 'border-accent bg-accent text-on-fill' : 'border-line bg-surface hover:bg-paper'}`}>
          {label}{count != null ? <span className="numbers"> ({toPersianDigits(count || 0)})</span> : null}
        </button>;
      })}
    </div>
    {error ? <p role="alert" className="mt-4 rounded-lg border border-expense/40 bg-expense/10 px-3 py-2 text-sm font-bold text-expense">{error}</p> : null}
    {!data && !error ? <p className="mt-4 text-sm text-muted">در حال خواندن…</p> : null}
    {data && !data.items.length ? <p className="mt-4 rounded-lg border border-line bg-surface px-3 py-4 text-sm text-muted">در این وضعیت گزارشی نیست.</p> : null}
    {data?.items.length ? <ul className="mt-4 grid gap-3">{data.items.map((item) => <ReportCard key={`${item.id}-${item.updatedAt}`} item={item} onSaved={load} notify={notify} />)}</ul> : null}
  </section>;
}
