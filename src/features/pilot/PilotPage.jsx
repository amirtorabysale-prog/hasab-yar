import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { toPersianDigits } from '../../lib/format.js';
import { QuickDateInput } from '../../components/QuickDateInput.jsx';

// کارکرد اندازه‌گیری‌شدهٔ حساب‌یار برای ارائه و آزمون در دفتر. عددها از server/pilot.js
// می‌آیند؛ این صفحه فقط نشانشان می‌دهد و هیچ عددی را خودش نمی‌سازد.

const TIMER_KEY = 'hesab-yar-pilot-timer';
const fa = (value) => toPersianDigits(value);
const percent = (value) => (value == null ? '—' : `${fa(Math.round(value * 100))}٪`);
const minutesOf = (seconds) => (seconds == null ? '—' : fa(Math.round((seconds / 60) * 10) / 10));
const hoursOf = (seconds) => fa(Math.round((seconds / 3600) * 10) / 10);
const clockOf = (seconds) => {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return fa(`${h ? `${h}:` : ''}${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`);
};
const dateTime = (iso) => new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));

function readTimer() {
  try { return JSON.parse(localStorage.getItem(TIMER_KEY) || 'null'); } catch { return null; }
}
function writeTimer(value) {
  try { if (value) localStorage.setItem(TIMER_KEY, JSON.stringify(value)); else localStorage.removeItem(TIMER_KEY); } catch { /* حالت خصوصی */ }
}

function Tile({ label, value, hint, tone = '' }) {
  return <div className="rounded-xl border border-line bg-surface px-3 py-3">
    <p className="text-[12px] text-muted">{label}</p>
    <p className={`numbers mt-1 text-2xl font-extrabold ${tone}`}>{value}</p>
    {hint ? <p className="mt-1 text-xs leading-5 text-muted">{hint}</p> : null}
  </div>;
}

/** دو میله برای دو عدد؛ نام هر میله متن است، نه رنگ. */
function ComparisonBars({ hesabyar, baseline }) {
  const max = Math.max(hesabyar, baseline) || 1;
  const rows = [
    { label: 'حساب‌یار', seconds: hesabyar, fill: 'bg-accent' },
    { label: 'پارسیان (زمان‌سنجی)', seconds: baseline, fill: 'bg-muted/60' },
  ];
  return <dl className="mt-4 grid gap-3">
    {rows.map((row) => <div key={row.label} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] items-center gap-3">
      <dt className="text-[13px] font-bold">{row.label}</dt>
      <dd className="flex min-w-0 items-center gap-2">
        <span className={`block h-3 rounded-e ${row.fill}`} style={{ width: `${Math.max(2, (row.seconds / max) * 100)}%` }} aria-hidden="true" />
        <span className="numbers shrink-0 text-[13px] font-bold">{minutesOf(row.seconds)} دقیقه</span>
      </dd>
    </div>)}
  </dl>;
}

function Progress({ label, value, target }) {
  const done = value >= target;
  return <li className="flex items-center justify-between gap-3 border-b border-line py-2 text-[13px] last:border-0">
    <span>{label}</span>
    <span className={`numbers font-bold ${done ? 'text-income' : 'text-muted'}`}>{done ? '✓ ' : ''}{fa(Math.round(value))} از {fa(target)}</span>
  </li>;
}

function Headline({ summary, thresholds }) {
  const comparison = summary.comparison;
  if (!comparison.sufficient) {
    return <section aria-labelledby="pilot-headline" className="mt-5 rounded-xl border border-accent/40 bg-warn-bg px-4 py-4">
      <h2 id="pilot-headline" className="font-extrabold text-accent">هنوز ادعای صرفه‌جویی نمی‌کنیم</h2>
      <p className="mt-1 max-w-2xl text-[13px] leading-6 text-muted">عدد صرفه‌جویی فقط با دادهٔ کافی ساخته می‌شود؛ عدد زودهنگام در ارائه بیشتر ضرر دارد تا نبودنش. تا این‌جا:</p>
      <ul className="mt-3 max-w-xl rounded-lg border border-line bg-surface px-3">
        <Progress label="سند ثبت‌شده در حساب‌یار" value={summary.volume.documents} target={thresholds.documents} />
        <Progress label="دقیقه کار فعال در حساب‌یار" value={summary.time.activeSeconds / 60} target={thresholds.activeSeconds / 60} />
        <Progress label="نشست زمان‌سنجی پارسیان" value={summary.baseline.sessions} target={thresholds.baselineSessions} />
        <Progress label="سند در زمان‌سنجی پارسیان" value={summary.baseline.documents} target={thresholds.baselineDocuments} />
      </ul>
    </section>;
  }
  const saved = comparison.savedPercent;
  const faster = saved >= 0;
  return <section aria-labelledby="pilot-headline" className="mt-5 rounded-xl border border-line bg-surface px-4 py-4">
    <p className="text-[13px] text-muted">زمان هر سند، حساب‌یار در برابر پارسیان</p>
    <h2 id="pilot-headline" className={`numbers mt-1 text-3xl font-extrabold ${faster ? 'text-income' : 'text-expense'}`}>
      {fa(Math.abs(Math.round(saved)))}٪ {faster ? 'کمتر' : 'بیشتر'}
    </h2>
    <p className="mt-1 text-[13px] leading-6">
      {faster
        ? <>برای هر سند <b className="numbers">{minutesOf(comparison.savedSecondsPerDocument)}</b> دقیقه کمتر؛ با آهنگ همین بازه یعنی حدود <b className="numbers">{fa(Math.round(comparison.savedHoursPerMonth * 10) / 10)}</b> ساعت در ماه.</>
        : <>برای هر سند <b className="numbers">{minutesOf(-comparison.savedSecondsPerDocument)}</b> دقیقه بیشتر از پارسیان. این عدد پنهان نمی‌شود؛ علتش را در ثبت‌ها و صف حسابدار پیدا کن.</>}
    </p>
    <ComparisonBars hesabyar={comparison.hesabyarSecondsPerDocument} baseline={comparison.baselineSecondsPerDocument} />
  </section>;
}

/** زمان‌سنج پارسیان: شروع ← کار در پارسیان ← توقف ← تعداد سند. روی همین پرونده ثبت می‌شود. */
function BaselineTimer({ notify, onSaved }) {
  const [timer, setTimer] = useState(readTimer);
  const [now, setNow] = useState(Date.now());
  const [form, setForm] = useState({ documents: '', rows: '', note: '' });
  const [busy, setBusy] = useState(false);
  const running = Boolean(timer?.startedAt && !timer.endedAt);

  useEffect(() => {
    if (!running) return undefined;
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [running]);

  const start = () => { const next = { startedAt: new Date().toISOString() }; writeTimer(next); setTimer(next); setNow(Date.now()); };
  const stop = () => { const next = { ...timer, endedAt: new Date().toISOString() }; writeTimer(next); setTimer(next); };
  const discard = () => { writeTimer(null); setTimer(null); setForm({ documents: '', rows: '', note: '' }); };
  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await api.savePilotBaseline({ startedAt: timer.startedAt, endedAt: timer.endedAt, documents: Number(form.documents), rows: Number(form.rows) || 0, note: form.note });
      discard();
      notify('نشست زمان‌سنجی پارسیان ثبت شد.');
      await onSaved();
    } catch (error) { notify(error.message); }
    setBusy(false);
  };

  const elapsed = timer?.startedAt ? ((timer.endedAt ? Date.parse(timer.endedAt) : now) - Date.parse(timer.startedAt)) / 1000 : 0;
  return <section aria-labelledby="pilot-timer" className="rounded-xl border border-line bg-surface px-4 py-4 report-print-hide">
    <h2 id="pilot-timer" className="font-extrabold">زمان‌سنج پارسیان</h2>
    <p className="mt-1 text-[13px] leading-6 text-muted">همان نوع کاری که در حساب‌یار می‌کنی، این بار در پارسیان: زمان‌سنج را بزن، در پارسیان سند بزن، بعد متوقف کن و تعداد سندها را بنویس. بستن صفحه زمان‌سنج را از کار نمی‌اندازد.</p>
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <span className="numbers min-w-24 text-2xl font-extrabold" role="timer" aria-live="off">{clockOf(elapsed)}</span>
      {!timer && <button type="button" onClick={start} className="tap h-10 rounded-lg bg-accent px-4 text-sm font-bold text-on-fill hover:bg-accent/90">شروع زمان‌سنجی</button>}
      {running && <button type="button" onClick={stop} className="tap h-10 rounded-lg bg-accent px-4 text-sm font-bold text-on-fill hover:bg-accent/90">توقف</button>}
      {timer && <button type="button" onClick={discard} className="tap h-10 rounded-lg border border-line px-4 text-sm font-bold hover:bg-paper">دور ریختن</button>}
    </div>
    {timer?.endedAt ? <form onSubmit={save} className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,10rem)_minmax(0,10rem)_minmax(0,1fr)_auto] sm:items-end">
      <label className="grid gap-1 text-[13px] font-bold">تعداد سند در پارسیان
        <input required type="number" inputMode="numeric" min="1" max="5000" name="pilot-documents" value={form.documents} onChange={(event) => setForm({ ...form, documents: event.target.value })} className="tap rounded-lg border border-line bg-paper px-3 font-normal" />
      </label>
      <label className="grid gap-1 text-[13px] font-bold">تعداد ردیف (اختیاری)
        <input type="number" inputMode="numeric" min="0" name="pilot-rows" value={form.rows} onChange={(event) => setForm({ ...form, rows: event.target.value })} className="tap rounded-lg border border-line bg-paper px-3 font-normal" />
      </label>
      <label className="grid gap-1 text-[13px] font-bold">یادداشت (اختیاری)
        <input name="pilot-note" maxLength={500} value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} placeholder="مثلاً: ثبت فاکتورهای خرید آبان" className="tap rounded-lg border border-line bg-paper px-3 font-normal" />
      </label>
      <button disabled={busy} className="tap h-10 rounded-lg bg-accent px-4 text-sm font-bold text-on-fill disabled:opacity-45 hover:bg-accent/90">{busy ? 'در حال ثبت…' : 'ثبت نشست'}</button>
    </form> : null}
  </section>;
}

function BaselineList({ items, canDelete, onDelete }) {
  if (!items.length) return <p className="mt-2 text-[13px] text-muted">هنوز نشستی ثبت نشده است.</p>;
  return <div className="mt-2 overflow-x-auto">
    <table className="w-full min-w-[34rem] text-[13px]">
      <caption className="sr-only">نشست‌های زمان‌سنجی پارسیان</caption>
      <thead><tr className="border-b border-line text-right text-muted">
        <th scope="col" className="py-2 font-bold">شروع</th><th scope="col" className="py-2 font-bold">دقیقه</th><th scope="col" className="py-2 font-bold">سند</th>
        <th scope="col" className="py-2 font-bold">دقیقه/سند</th><th scope="col" className="py-2 font-bold">ثبت‌کننده</th><th scope="col" className="py-2 font-bold">یادداشت</th>
        {canDelete ? <th scope="col" className="py-2"><span className="sr-only">حذف</span></th> : null}
      </tr></thead>
      <tbody>{items.map((item) => <tr key={item.id} className="border-b border-line last:border-0">
        <td className="py-2">{dateTime(item.startedAt)}</td>
        <td className="numbers py-2">{minutesOf(item.durationSeconds)}</td>
        <td className="numbers py-2">{fa(item.documents)}</td>
        <td className="numbers py-2">{minutesOf(item.durationSeconds / item.documents)}</td>
        <td className="py-2">{item.user?.label || '—'}</td>
        <td className="py-2 text-muted">{item.note || '—'}</td>
        {canDelete ? <td className="py-2 text-left"><button type="button" onClick={() => onDelete(item)} className="tap rounded-lg border border-line px-3 text-xs font-bold hover:bg-paper" aria-label={`حذف نشست ${dateTime(item.startedAt)}`}>حذف</button></td> : null}
      </tr>)}</tbody>
    </table>
  </div>;
}

function FilesTable({ files }) {
  return <div className="mt-2 overflow-x-auto">
    <table className="w-full min-w-[46rem] text-[13px]">
      <caption className="sr-only">کارکرد هر پرونده</caption>
      <thead><tr className="border-b border-line text-right text-muted">
        {['پرونده', 'سند', 'زمان فعال (دقیقه)', 'دقیقه/سند حساب‌یار', 'دقیقه/سند پارسیان', 'صرفه‌جویی', 'ثبت آماده', 'اصلاح', 'صف باز', 'تحویل پارسیان']
          .map((title) => <th key={title} scope="col" className="py-2 font-bold">{title}</th>)}
      </tr></thead>
      <tbody>{files.map((file) => file.error
        ? <tr key={file.workspace.id} className="border-b border-line"><th scope="row" className="py-2 text-right font-bold">{file.workspace.name}</th><td colSpan={9} className="py-2 text-expense">{file.error}</td></tr>
        : <tr key={file.workspace.id} className="border-b border-line last:border-0">
          <th scope="row" className="py-2 text-right font-bold">{file.workspace.name}</th>
          <td className="numbers py-2">{fa(file.volume.documents)}</td>
          <td className="numbers py-2">{minutesOf(file.time.activeSeconds)}</td>
          <td className="numbers py-2">{minutesOf(file.comparison.hesabyarSecondsPerDocument)}</td>
          <td className="numbers py-2">{minutesOf(file.comparison.baselineSecondsPerDocument)}</td>
          <td className="numbers py-2">{file.comparison.savedPercent == null ? 'دادهٔ کافی نیست' : `${fa(Math.round(file.comparison.savedPercent))}٪`}</td>
          <td className="numbers py-2">{percent(file.quality.readyRate)}</td>
          <td className="numbers py-2">{fa(file.quality.corrections)}</td>
          <td className="numbers py-2">{fa(file.queue.open)}</td>
          <td className="numbers py-2">{fa(file.delivery.batches)}</td>
        </tr>)}</tbody>
    </table>
  </div>;
}

export function PilotPage({ access, notify }) {
  const [scope, setScope] = useState('workspace');
  const [range, setRange] = useState({ from: '', to: '' });
  const [report, setReport] = useState(null);
  const [baselines, setBaselines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const role = access?.workspace?.role || 'viewer';
  const canDelete = ['owner', 'manager'].includes(role);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [nextReport, nextBaselines] = await Promise.all([api.pilotReport({ scope, ...range }), api.pilotBaselines()]);
      setReport(nextReport);
      setBaselines(nextBaselines.items || []);
      setError('');
    } catch (failure) { setError(failure.message || 'خواندن گزارش پایلوت ممکن نشد.'); }
    setLoading(false);
  }, [scope, range]);

  useEffect(() => { load(); }, [load]);

  const exportExcel = async () => {
    try { await api.downloadPilotReport({ scope, ...range }); }
    catch (failure) { notify(failure.message); }
  };
  const removeBaseline = async (item) => {
    try { await api.deletePilotBaseline(item.id); notify('نشست زمان‌سنجی حذف شد.'); await load(); }
    catch (failure) { notify(failure.message); }
  };

  const summary = report?.summary;
  return <section className="mx-auto w-full max-w-[980px] px-4 py-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[13px] font-bold text-accent">پایلوت دفتر حسابداری</p>
        <h1 className="mt-1 text-xl font-extrabold">کارکرد حساب‌یار، اندازه‌گیری‌شده</h1>
        <p className="mt-1 max-w-2xl text-[13px] leading-6 text-muted">
          همهٔ عددها از خود دفتر می‌آیند: سندها، زمان فعال کار در حساب‌یار، زمان‌سنجی همان کار در پارسیان، صف حسابدار و تحویل به پارسیان. هیچ عددی از کاربر پرسیده نمی‌شود.
        </p>
        {report ? <p className="numbers mt-1 text-xs text-muted">بازه {fa(report.range.fromDay)} تا {fa(report.range.toDay)} ({fa(report.range.days)} روز) · {report.scope === 'portfolio' ? `${fa(summary.fileCount)} پرونده` : 'پروندهٔ فعال'}</p> : null}
      </div>
      <button type="button" onClick={exportExcel} disabled={!report} className="tap h-10 shrink-0 rounded-lg bg-accent px-4 text-sm font-bold text-on-fill disabled:opacity-45 hover:bg-accent/90">خروجی اکسل</button>
    </div>

    <div className="report-print-hide mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-line bg-surface px-3 py-3">
      <fieldset className="flex gap-1 rounded-lg border border-line p-1">
        <legend className="sr-only">دامنهٔ گزارش</legend>
        {[['workspace', 'همین پرونده'], ['portfolio', 'همهٔ پرونده‌های من']].map(([id, label]) => <label key={id} className={`tap flex cursor-pointer items-center rounded-md px-3 text-[13px] font-bold ${scope === id ? 'bg-accent text-on-fill' : 'hover:bg-paper'}`}>
          <input type="radio" name="pilot-scope" value={id} checked={scope === id} onChange={() => setScope(id)} className="sr-only" />{label}
        </label>)}
      </fieldset>
      <label className="grid gap-1 text-[12px] font-bold text-muted">از
        <QuickDateInput format="date" direction="past" aria-label="شروع بازه" value={range.from} onChange={(value) => setRange((previous) => ({ ...previous, from: value || '' }))} className="w-44" />
      </label>
      <label className="grid gap-1 text-[12px] font-bold text-muted">تا
        <QuickDateInput format="date" direction="past" aria-label="پایان بازه" value={range.to} onChange={(value) => setRange((previous) => ({ ...previous, to: value || '' }))} className="w-44" />
      </label>
      <button type="button" onClick={load} disabled={loading} className="tap h-10 rounded-lg border border-line px-4 text-sm font-bold disabled:opacity-45 hover:bg-paper">{loading ? 'در حال خواندن…' : 'بازخوانی'}</button>
      <button type="button" onClick={() => window.print()} className="tap h-10 rounded-lg border border-line px-4 text-sm font-bold hover:bg-paper">چاپ برای ارائه</button>
    </div>

    <p role="status" className="sr-only">{loading ? 'در حال خواندن گزارش پایلوت' : ''}</p>
    {error ? <p role="alert" className="mt-4 rounded-lg border border-expense/40 bg-expense/10 px-3 py-2 text-sm font-bold text-expense">{error}</p> : null}

    {summary ? <>
      <Headline summary={summary} thresholds={report.thresholds} />

      <h2 className="mt-6 text-[15px] font-extrabold">حجم و زمان</h2>
      <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="سند ثبت‌شده در حساب‌یار" value={fa(summary.volume.documents)} hint={`${fa(summary.volume.captureTotal)} ثبت گفتاری، متنی یا تصویری · ${fa(summary.volume.invoices)} فاکتور · ${fa(summary.volume.cheques)} چک`} />
        <Tile label="زمان فعال در حساب‌یار" value={`${hoursOf(summary.time.activeSeconds)} ساعت`} hint={summary.people.length ? `کار ${fa(summary.people.length)} نفر` : 'هنوز زمانی ثبت نشده'} />
        <Tile label="دقیقه برای هر سند — حساب‌یار" value={minutesOf(summary.comparison.hesabyarSecondsPerDocument)} hint="فقط با دادهٔ کافی" />
        <Tile label="دقیقه برای هر سند — پارسیان" value={minutesOf(summary.comparison.baselineSecondsPerDocument)} hint={`${fa(summary.baseline.sessions)} نشست زمان‌سنجی، ${fa(summary.baseline.documents)} سند`} />
      </div>

      <h2 className="mt-6 text-[15px] font-extrabold">دقت و کیفیت</h2>
      <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="ثبت آماده بی‌بازبینی" value={percent(summary.quality.readyRate)} tone="text-income" hint="ثبتی که بی‌نیاز به اصلاح کاربر آماده شد" />
        <Tile label="اصلاح پس از ثبت" value={percent(summary.quality.correctionRate)} hint={`${fa(summary.quality.corrections)} سند معکوس`} />
        <Tile label="برگشت از کنترل" value={percent(summary.quality.returnRate)} hint={`${fa(summary.quality.returned)} سند با دلیل برگشت خورد`} />
        <Tile label="پیشنهاد AI پذیرفته" value={percent(summary.quality.aiAcceptRate)} hint={`${fa(summary.quality.aiAccepted)} پذیرفته، ${fa(summary.quality.aiRejected)} رد`} />
      </div>

      <h2 className="mt-6 text-[15px] font-extrabold">صف حسابدار و تحویل به پارسیان</h2>
      <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="ورودی صف حسابدار" value={fa(summary.queue.created)} hint={`${fa(summary.queue.resolved)} رسیدگی‌شده · ${fa(summary.queue.open)} باز`} />
        <Tile label="میانهٔ زمان رسیدگی" value={summary.queue.medianResolveHours == null ? '—' : `${fa(Math.round(summary.queue.medianResolveHours * 10) / 10)} ساعت`} hint={report.scope === 'portfolio' ? 'میانهٔ میانهٔ پرونده‌ها' : 'از ورود به صف تا ثبت یا رد'} />
        <Tile label="بستهٔ انتقال پارسیان" value={fa(summary.delivery.batches)} hint={`${fa(summary.delivery.delivered)} تحویل‌شده · ${fa(summary.delivery.rows)} ردیف`} />
        <Tile label="آزمون ورود در پارسیان" value={`${fa(summary.delivery.trialsPassed)} موفق`} tone={summary.delivery.trialsFailed ? 'text-expense' : ''} hint={`${fa(summary.delivery.trialsFailed)} ناموفق`} />
      </div>

      {report.scope === 'portfolio' ? <section aria-labelledby="pilot-files" className="mt-6">
        <h2 id="pilot-files" className="text-[15px] font-extrabold">هر پرونده</h2>
        <FilesTable files={report.files} />
      </section> : null}

      {summary.people.length ? <section aria-labelledby="pilot-people" className="mt-6">
        <h2 id="pilot-people" className="text-[15px] font-extrabold">زمان فعال هر نفر</h2>
        <ul className="mt-2 flex flex-wrap gap-2 text-[13px]">
          {summary.people.map((item) => <li key={item.user?.id || item.user?.label} className="rounded-lg border border-line bg-surface px-3 py-1.5">
            {item.user?.label || '—'} · <b className="numbers">{hoursOf(item.seconds)}</b> ساعت در <span className="numbers">{fa(item.files)}</span> پرونده
          </li>)}
        </ul>
      </section> : null}
    </> : null}

    <div className="mt-6 grid gap-4">
      <BaselineTimer notify={notify} onSaved={load} />
      <section aria-labelledby="pilot-sessions" className="rounded-xl border border-line bg-surface px-4 py-4">
        <h2 id="pilot-sessions" className="font-extrabold">نشست‌های زمان‌سنجی همین پرونده</h2>
        <BaselineList items={baselines} canDelete={canDelete} onDelete={removeBaseline} />
      </section>
    </div>

    {report ? <details className="mt-6 rounded-xl border border-line bg-surface px-4 py-3">
      <summary className="cursor-pointer text-[13px] font-bold">تعریف دقیق هر شاخص</summary>
      <dl className="mt-3 grid gap-3 text-[13px] leading-6">
        {report.definitions.map((item) => <div key={item.title}><dt className="font-bold">{item.title}</dt><dd className="text-muted">{item.text}</dd></div>)}
      </dl>
    </details> : null}
  </section>;
}
