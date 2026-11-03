import { useEffect, useId, useRef, useState } from 'react';
import { ImagePlus, Mic, RotateCcw, Square, Trash2, X } from 'lucide-react';
import { api } from '../../lib/api.js';
import { reportContext } from '../../lib/diagnostics.js';
import { toPersianDigits } from '../../lib/format.js';
import { useSheetA11y } from '../../components/sheetA11y.js';
import { MAX_RECORDING_SECONDS, useReportRecorder } from './useReportRecorder.js';

// برگهٔ «گزارش مشکل»: از هر صفحه، با متن، صدا یا تصویر. صفحهٔ فعلی و آخرین خطاهای
// همین نشست خودکار پیوست می‌شوند و پیش از فرستادن به کاربر نشان داده می‌شوند.

const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const DRAFT_KEY = 'hesab-yar-problem-report-draft';

const clock = (value) => {
  const total = Math.max(0, Math.floor(value));
  return toPersianDigits(`${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`);
};
const when = (iso) => {
  try { return new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)); }
  catch { return ''; }
};
const readDraft = () => { try { return sessionStorage.getItem(DRAFT_KEY) || ''; } catch { return ''; } };
const writeDraft = (value) => { try { if (value) sessionStorage.setItem(DRAFT_KEY, value); else sessionStorage.removeItem(DRAFT_KEY); } catch { /* حالت خصوصی */ } };

function VoiceRecorder({ recorder, disabled }) {
  const { state, seconds, recording, error, start, stop, discard, supported } = recorder;
  if (!supported) return <p className="text-xs leading-6 text-muted">این مرورگر ضبط صدا ندارد؛ مشکل را بنویس.</p>;
  return <div className="grid gap-2">
    <div className="flex flex-wrap items-center gap-2">
      {state === 'recording'
        ? <button type="button" onClick={stop} className="tap flex items-center gap-2 rounded-lg bg-expense px-4 text-sm font-extrabold text-on-fill hover:bg-expense/90">
          <Square size={16} aria-hidden="true" />توقف ضبط
        </button>
        : state === 'done'
          ? <>
            <button type="button" onClick={start} disabled={disabled} className="tap flex items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-bold hover:bg-paper disabled:opacity-45"><RotateCcw size={16} aria-hidden="true" />ضبط دوباره</button>
            <button type="button" onClick={discard} disabled={disabled} className="tap flex items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-bold hover:bg-paper disabled:opacity-45"><Trash2 size={16} aria-hidden="true" />حذف صدا</button>
          </>
          : <button type="button" onClick={start} disabled={disabled || state === 'requesting'} className="tap flex items-center gap-2 rounded-lg border border-accent/50 bg-surface px-4 text-sm font-extrabold text-accent hover:bg-accent/10 disabled:opacity-45">
            <Mic size={17} aria-hidden="true" />{state === 'requesting' ? 'در انتظار اجازهٔ میکروفن…' : 'ضبط صدا'}
          </button>}
      {state === 'recording' ? <span className="numbers flex items-center gap-2 text-sm font-bold">
        <span className="h-2.5 w-2.5 rounded-full bg-expense motion-safe:animate-pulse" aria-hidden="true" />
        <span role="timer" aria-live="off">{clock(seconds)}</span>
        <span className="text-xs font-normal text-muted">از {clock(MAX_RECORDING_SECONDS)}</span>
      </span> : null}
    </div>
    {/* ناحیهٔ اعلام از پیش سوار است تا تغییر وضعیت خوانده شود. */}
    <p role="status" className="sr-only">{state === 'recording' ? 'ضبط شروع شد. هر وقت تمام شد، توقف ضبط را بزن.' : state === 'done' ? `صدا ضبط شد، ${clock(seconds)}.` : ''}</p>
    {state === 'done' && recording ? <audio controls src={recording.url} className="h-10 w-full max-w-sm" aria-label="پخش صدای ضبط‌شده" /> : null}
    {error ? <p className="text-xs leading-6 text-expense">{error}</p> : null}
  </div>;
}

function PastReports() {
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);
  const load = async (event) => {
    if (!event.currentTarget.open || items) return;
    try { setItems((await api.myProblemReports()).items || []); } catch { setFailed(true); }
  };
  return <details onToggle={load} className="mt-4 rounded-lg border border-line bg-surface px-3 py-2">
    <summary className="cursor-pointer text-[13px] font-bold">گزارش‌های قبلی من</summary>
    {failed ? <p className="mt-2 text-xs text-expense">خواندن گزارش‌های قبلی ممکن نشد.</p>
      : items == null ? <p className="mt-2 text-xs text-muted">در حال خواندن…</p>
        : !items.length ? <p className="mt-2 text-xs text-muted">هنوز گزارشی نفرستاده‌ای.</p>
          : <ul className="mt-2 divide-y divide-line">{items.map((item) => <li key={item.id} className="py-2 text-[13px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted">{when(item.createdAt)}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${item.status === 'resolved' ? 'bg-income/10 text-income' : 'bg-paper text-muted'}`}>{item.statusLabel}</span>
            </div>
            <p className="mt-1 line-clamp-2 leading-6">{item.description || (item.hasAudio ? 'پیام صوتی' : '—')}</p>
            {item.adminNote ? <p className="mt-1 rounded-md bg-paper px-2 py-1 text-xs leading-6"><b>پاسخ: </b>{item.adminNote}</p> : null}
          </li>)}</ul>}
  </details>;
}

/**
 * `where` نام صفحه برای کاربر است (مسیر بالای صفحه)؛ `screen` و `section` شناسهٔ همان.
 * `prefill` برای جاهایی است که خودِ خطا گزارش را باز می‌کند (صفحهٔ خطای نمایش).
 */
export function ProblemReportSheet({ close, where = '', screen = '', section = '', experience = '', trigger = 'button', prefill = '', notify }) {
  const sheetRef = useSheetA11y(close);
  const descriptionId = useId();
  const hintId = useId();
  const errorId = useId();
  const [description, setDescription] = useState(() => readDraft() || prefill);
  const [image, setImage] = useState(null);
  const [attachContext, setAttachContext] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(null);
  const recorder = useReportRecorder();
  const fileRef = useRef(null);
  const textRef = useRef(null);
  // زمینه همان لحظهٔ بازشدن گرفته می‌شود؛ خطاهایی که بعد از آن رخ دهند مال این گزارش نیستند.
  const [context] = useState(() => reportContext({ trigger, experience }));

  useEffect(() => () => { if (image?.url) URL.revokeObjectURL(image.url); }, [image]);

  const chooseImage = (file) => {
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) { setError('فقط تصویر PNG، JPEG یا WebP پذیرفته می‌شود.'); return; }
    if (file.size > IMAGE_MAX_BYTES) { setError('تصویر بیش از ۵ مگابایت است.'); return; }
    setError('');
    setImage({ file, url: URL.createObjectURL(file) });
  };
  // تصویر صفحه را می‌شود مستقیم در کادر متن چسباند (Ctrl+V بعد از PrintScreen).
  const onPaste = (event) => {
    const file = [...(event.clipboardData?.files || [])].find((item) => item.type.startsWith('image/'));
    if (file) { event.preventDefault(); chooseImage(file); }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (recorder.state === 'recording') { setError('اول ضبط صدا را متوقف کن.'); return; }
    const hasAudio = recorder.state === 'done' && recorder.recording;
    if (!hasAudio && description.trim().length < 5) {
      setError('چند کلمه بنویس که چه شد، یا صدایت را ضبط کن.');
      textRef.current?.focus();
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await api.sendProblemReport({
        description: description.trim(), screen, section,
        context: attachContext ? { ...context, where } : { where, trigger },
        audio: hasAudio ? recorder.recording.blob : null, audioSeconds: hasAudio ? recorder.recording.seconds : null,
        image: image?.file || null,
      });
      writeDraft('');
      setSent(result.item);
      notify?.('گزارش مشکل رسید؛ ممنون.');
    } catch (failure) {
      // متن، صدا و تصویر سر جایشان می‌مانند تا با یک دکمه دوباره فرستاده شوند.
      setError(failure.message || 'فرستادن گزارش انجام نشد؛ دوباره تلاش کن.');
    }
    setBusy(false);
  };

  return <div ref={sheetRef} className="fixed inset-0 z-[90] flex items-end justify-center bg-scrim/40 backdrop-blur-[2px] sm:items-center" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) close(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby={`${descriptionId}-title`} className="sheet-in max-h-[92vh] w-full max-w-[600px] overflow-y-auto rounded-t-2xl bg-paper p-4 pb-[calc(env(safe-area-inset-bottom)+20px)] shadow-2xl sm:rounded-2xl">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={`${descriptionId}-title`} className="text-lg font-extrabold">گزارش مشکل</h2>
          <p className="mt-1 text-xs leading-6 text-muted">{where ? <>از صفحهٔ <b className="text-ink">{where}</b>. </> : null}هر چه کار نکرد یا گیج‌کننده بود بگو؛ مستقیم به تیم حساب‌یار می‌رسد.</p>
        </div>
        <button type="button" onClick={close} className="tap grid shrink-0 place-items-center rounded-lg border border-line hover:bg-surface" aria-label="بستن گزارش مشکل"><X size={19} aria-hidden="true" /></button>
      </header>

      {sent ? <div className="mt-5 rounded-xl border border-income/40 bg-income/10 p-4">
        <p className="font-extrabold text-income">گزارش رسید</p>
        <p className="mt-1 text-[13px] leading-7">ممنون. وضعیتش را از «گزارش‌های قبلی من» در همین برگه ببین؛ اگر جوابی داده شود همان‌جا می‌آید.</p>
        <p className="numbers mt-1 text-xs text-muted">شمارهٔ پیگیری: <span dir="ltr">{sent.id.slice(0, 8)}</span></p>
        <button type="button" autoFocus onClick={close} className="tap mt-3 w-full rounded-lg bg-accent font-extrabold text-on-fill hover:bg-accent/90">بستن</button>
      </div> : <form onSubmit={submit} noValidate className="mt-4 grid gap-4">
        <label htmlFor={descriptionId} className="grid gap-1.5 text-[13px] font-bold">چه اتفاقی افتاد؟
          <textarea
            id={descriptionId} ref={textRef} name="problem-description" rows={4} maxLength={4000}
            value={description} onChange={(event) => { setDescription(event.target.value); writeDraft(event.target.value); }} onPaste={onPaste}
            aria-describedby={`${hintId}${error ? ` ${errorId}` : ''}`} aria-invalid={error && !description.trim() ? 'true' : undefined}
            placeholder="مثلاً: فاکتور را ذخیره کردم ولی در فهرست نیامد."
            className="rounded-lg border border-line bg-surface px-3 py-2 text-[15px] font-normal leading-7"
          />
          <span id={hintId} className="text-xs font-normal text-muted">می‌توانی به‌جای نوشتن، صدایت را ضبط کنی، یا تصویر صفحه را این‌جا بچسبانی.</span>
        </label>

        <fieldset className="grid gap-2">
          <legend className="mb-1 text-[13px] font-bold">صدا (اختیاری)</legend>
          <VoiceRecorder recorder={recorder} disabled={busy} />
        </fieldset>

        <fieldset className="grid gap-2">
          <legend className="mb-1 text-[13px] font-bold">تصویر صفحه (اختیاری)</legend>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} aria-hidden="true"
            onChange={(event) => { chooseImage(event.target.files?.[0]); event.target.value = ''; }} />
          {image ? <div className="flex items-center gap-3">
            <img src={image.url} alt="تصویر پیوست‌شده" className="h-16 w-24 rounded-md border border-line object-cover" />
            <button type="button" onClick={() => setImage(null)} disabled={busy} className="tap flex items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-bold hover:bg-paper"><Trash2 size={16} aria-hidden="true" />حذف تصویر</button>
          </div> : <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="tap flex w-fit items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-bold hover:bg-paper"><ImagePlus size={17} aria-hidden="true" />افزودن تصویر</button>}
        </fieldset>

        <details className="rounded-lg border border-line bg-surface px-3 py-2">
          <summary className="cursor-pointer text-[13px] font-bold">اطلاعات فنی که همراه می‌رود</summary>
          <label className="mt-2 flex items-start gap-2 text-[13px]">
            <input type="checkbox" checked={attachContext} onChange={(event) => setAttachContext(event.target.checked)} className="mt-1 h-4 w-4" />
            <span>نشانی صفحه، اندازهٔ پنجره، اتصال اینترنت و {toPersianDigits(context.errors.length)} خطای آخر همین نشست را پیوست کن. مبلغ و متن ثبت‌هایت فرستاده نمی‌شود.</span>
          </label>
          {attachContext && context.errors.length ? <ul className="mt-2 grid gap-1 text-xs leading-6 text-muted">
            {context.errors.map((item) => <li key={`${item.at}-${item.path}`} className="rounded bg-paper px-2"><span dir="ltr">{item.status || item.kind} {item.path}</span> — {item.message || item.code}</li>)}
          </ul> : null}
        </details>

        <p id={errorId} role="alert" className="text-sm font-bold text-expense empty:hidden">{error}</p>

        <div className="grid grid-cols-[2fr_1fr] gap-2">
          <button type="submit" disabled={busy} className="tap rounded-lg bg-accent font-extrabold text-on-fill hover:bg-accent/90 disabled:opacity-45">{busy ? 'در حال فرستادن…' : 'فرستادن گزارش'}</button>
          <button type="button" onClick={close} disabled={busy} className="tap rounded-lg border border-line bg-surface font-bold hover:bg-paper">انصراف</button>
        </div>
      </form>}

      <PastReports />
    </section>
  </div>;
}

export default ProblemReportSheet;
