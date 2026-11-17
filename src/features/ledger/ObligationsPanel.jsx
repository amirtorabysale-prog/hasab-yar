// برگهٔ «طلب و بدهی»: اشخاص، طلب یا بدهی تازه (دستی یا با صدا) و چک‌ها.
//
// از src/features/ledger/LedgerPage.jsx جدا شد. در بازطراحی (۲۷ آبان ۱۴۰۵) فقط نما عوض شد: نوار خلاصه که
// خودش فیلتر است، جدول به‌جای کارت، و فرم با برچسب دیدنی. مسیر صدا و ثبت دست نخورده است.

import { Mic } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../lib/api.js';
import { PersianDateInput } from '../../components/common.jsx';
import { createPersianRecognizer, liveSpeechSupported } from '../../lib/liveSpeech.js';
import { createWavRecorder } from '../../lib/wavRecorder.js';
import { detectVoiceIntent } from '../../../shared/voiceIntent.js';
import { draftInLedgerUnit } from '../../../shared/amountUnit.js';
import { formatAmount, persianDate, toPersianDigits, unitLabel } from '../../lib/format.js';
import { normalizePersian } from '../../../shared/normalize.js';
import { withCounterpartyConfirmation } from '../../lib/counterpartyPrompt.js';
import { ListCount, ListEmpty, SearchPicker, ShowMore, contactOptions, useListView } from '../../components/LongList.jsx';
import { FacetSearch } from '../../components/FacetSearch.jsx';
import { useStickyState } from '../../lib/stickyState.js';
import { askConfirm, askText } from '../../components/AppDialog.jsx';

const obligationKeys = (item) => [item.title, item.contactName];
const OBLIGATION_FILTERS = {
  receivable: (item) => item.direction === 'receivable',
  payable: (item) => item.direction === 'payable',
  overdue: (item) => Boolean(item.dueAt) && Date.parse(item.dueAt) < Date.now(),
};
const openAmount = (item) => Number(item.remaining ?? item.amount) || 0;
// سال در سررسید می‌ماند: طلبِ سال بعد با «۲۱ آبان» خالی اشتباه خوانده می‌شود.
const dueText = (iso) => new Intl.DateTimeFormat('fa-IR-u-ca-persian').format(new Date(iso));

/** خلاصهٔ اسناد باز برای نوار بالای فهرست: جمع ماندهٔ طلب، جمع ماندهٔ بدهی و شمار سررسیدگذشته‌ها. */
export function obligationSummary(items = []) {
  const summary = { receivable: 0, payable: 0, receivableCount: 0, payableCount: 0, overdueCount: 0 };
  for (const item of items) {
    const side = item.direction === 'receivable' ? 'receivable' : 'payable';
    summary[side] += openAmount(item);
    summary[`${side}Count`] += 1;
    if (OBLIGATION_FILTERS.overdue(item)) summary.overdueCount += 1;
  }
  return summary;
}

/** سندی که سند حسابداری قطعی ندارد تسویه نمی‌شود؛ دلیلش کنار عنوان گفته می‌شود. */
export function obligationHold(item) {
  if (item?.journalStatus === 'posted') return null;
  return item?.journalStatus === 'legacy'
    ? { label: 'بی‌سند اولیه', hint: 'سند اولیه ندارد؛ مانده با حسابدار تطبیق داده شود.' }
    : { label: 'سند قطعی نشده', hint: 'سند اولیه هنوز قطعی نشده است؛ در صف بررسی پیگیری می‌شود.' };
}

export function ObligationsPanel({ contacts: initialContacts, notify, refresh, onDefineContact = null }) {
  const [contacts, setContacts] = useState(initialContacts || []);
  const [items, setItems] = useState([]);
  const [query, setQuery] = useStickyState('obligations.query', '');
  const [listFilter, setListFilter] = useStickyState('obligations.filter', '');
  const view = useListView(items, { query, keys: obligationKeys, filter: OBLIGATION_FILTERS[listFilter] || null });
  const counts = useMemo(() => Object.fromEntries(Object.entries(OBLIGATION_FILTERS).map(([key, test]) => [key, items.filter(test).length])), [items]);
  const summary = useMemo(() => obligationSummary(items), [items]);
  const [draft, setDraft] = useState({ title: '', amount: '', direction: 'receivable', contactId: '', dueAt: '', occurredAt: '' });
  const [dictating, setDictating] = useState(false);
  const [busyVoice, setBusyVoice] = useState(false);
  const [heard, setHeard] = useState('');
  const recognizerRef = useRef(null);
  const wavRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const audioContextRef = useRef(null);
  const liveFailedRef = useRef(false);
  const load = useCallback(async () => { const [people, obligations] = await Promise.all([api.contacts(), api.obligations('open')]); setContacts(people.items); setItems(obligations.items); }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => () => {
    recognizerRef.current?.stop?.();
    wavRecorderRef.current?.dispose?.();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    audioContextRef.current?.close().catch(() => {});
  }, []);
  const add = async (event) => {
    event.preventDefault();
    // نام گفته‌شده همراه ثبت می‌رود؛ سرور شخص را پیدا یا ایجاد می‌کند تا کاربر
    // مجبور نباشد اول شخص را دستی بسازد.
    try {
      await withCounterpartyConfirmation((counterpartyResolution) => api.saveObligation({ ...draft, contactName: draft.contactId ? '' : draft.spokenName || '', counterpartyResolution }));
    } catch (error) { notify(error.message); return; }
    setDraft({ title: '', amount: '', direction: 'receivable', contactId: '', dueAt: '', occurredAt: '' });
    setHeard('');
    notify('طلب یا بدهی ثبت شد.');
    load();
    refresh();
  };

  /**
   * گفتهٔ کاربر روی همین صفحه تفسیر می‌شود، نه به‌عنوان تراکنش.
   *
   * تشخیص با تایپ زندهٔ مرورگر انجام می‌شود؛ نه سهمیهٔ صوت هوشمند مصرف می‌کند و
   * نه منتظر سرور می‌ماند. چیزی خودکار ذخیره نمی‌شود: فرم پر می‌شود و ثبت با
   * دکمهٔ خود کاربر است.
   */
  const applySpokenObligation = (transcript) => {
    const found = draftInLedgerUnit(detectVoiceIntent(transcript, { context: 'obligation' }));
    if (!found || !['obligation', 'cheque'].includes(found.intent)) {
      notify('از این جمله طلب یا بدهی برداشت نشد. مثلاً بگو «حسن سه میلیون بدهکار شد».');
      return;
    }
    const matched = found.contactName
      ? contacts.find((item) => normalizePersian(item.name) === normalizePersian(found.contactName))
      : null;
    setDraft((current) => ({
      ...current,
      title: found.contactName || found.title || current.title,
      amount: found.amount ? String(found.amount) : '',
      direction: found.direction || current.direction,
      contactId: matched?.id || '',
      spokenName: matched ? '' : found.contactName || '',
      dueAt: found.dueAt || current.dueAt,
      occurredAt: found.occurredAt || current.occurredAt,
    }));
    if (found.ambiguous) notify('جمله هم نشانهٔ طلب داشت هم بدهی؛ جهت را خودت انتخاب کن.');
    else if (!found.amount) notify(`«${found.contactName || 'طرف حساب'}» ثبت شد؛ مبلغ را بنویس.`);
  };

  /**
   * وقتی تشخیص زندهٔ مرورگر جواب نمی‌دهد، صدا روی سرور بررسی می‌شود.
   *
   * تشخیص زندهٔ Chrome به سرویس بیرونی وصل می‌شود و در بعضی شبکه‌ها اصلاً بالا
   * نمی‌آید. بدون این مسیر، دکمهٔ میکروفن روی همان دستگاه‌ها فقط یک پیام خطا بود.
   * این مسیر سهمیهٔ «پردازش صوت هوشمند» مصرف می‌کند و صریح گفته می‌شود.
   */
  const reviewRecordingOnServer = async () => {
    const capture = wavRecorderRef.current?.stop() || null;
    wavRecorderRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    audioContextRef.current?.close().catch(() => {});
    audioContextRef.current = null;
    if (!capture?.blob || capture.durationMs < 400) return false;
    setBusyVoice(true);
    try {
      const result = await api.parseAudio(capture.blob, { attemptId: crypto.randomUUID() });
      const transcript = result.transcript || '';
      setHeard(transcript);
      if (!transcript.trim()) { notify('از این صدا متنی درنیامد؛ دوباره و شمرده‌تر بگو.'); return true; }
      applySpokenObligation(transcript);
      return true;
    } catch (error) {
      notify(error.code === 'PLAN_QUOTA_EXCEEDED'
        ? 'تشخیص زندهٔ مرورگر جواب نداد و سهمیهٔ بررسی روی سرور هم تمام شده؛ فعلاً دستی بنویس.'
        : error.message);
      return true;
    } finally { setBusyVoice(false); }
  };

  const stopDictation = () => {
    recognizerRef.current?.stop();
    recognizerRef.current = null;
    setDictating(false);
  };

  const toggleDictation = async () => {
    if (dictating) { stopDictation(); return; }
    setHeard('');
    liveFailedRef.current = false;
    let latest = '';
    // صدا از همان ابتدا ضبط می‌شود، حتی وقتی تشخیص زنده کار می‌کند: اگر وسط کار
    // شکست بخورد، گفتهٔ کاربر از دست نمی‌رود و همان ضبط روی سرور بررسی می‌شود.
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      streamRef.current = stream;
      const context = new (window.AudioContext || window.webkitAudioContext)();
      audioContextRef.current = context;
      wavRecorderRef.current = createWavRecorder(context, stream);
    } catch {
      notify('میکروفن در دسترس نیست یا اجازه‌اش داده نشده است.');
      return;
    }
    if (!liveSpeechSupported()) {
      // مرورگری که تایپ زنده ندارد مستقیم به مسیر سرور می‌رود؛ پیام پیش از مصرف.
      notify('این مرورگر تایپ زندهٔ فارسی ندارد؛ صدا روی سرور بررسی می‌شود و از سهمیهٔ صوت هوشمند کم می‌کند.');
      setDictating(true);
      liveFailedRef.current = true;
      return;
    }
    const recognizer = createPersianRecognizer({
      onUpdate: (snapshot) => { latest = snapshot.transcript; setHeard(snapshot.transcript); },
      onEnd: async () => {
        setDictating(false);
        recognizerRef.current = null;
        if (latest.trim()) {
          wavRecorderRef.current?.dispose?.();
          wavRecorderRef.current = null;
          streamRef.current?.getTracks().forEach((track) => track.stop());
          streamRef.current = null;
          audioContextRef.current?.close().catch(() => {});
          audioContextRef.current = null;
          applySpokenObligation(latest);
          return;
        }
        if (liveFailedRef.current) { await reviewRecordingOnServer(); return; }
        // تشخیص زنده سالم بود ولی چیزی نگفت: ضبط دور ریخته می‌شود، نه اینکه
        // بی‌دلیل سهمیهٔ سرور خرج شود.
        wavRecorderRef.current?.dispose?.();
        wavRecorderRef.current = null;
        streamRef.current?.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        audioContextRef.current?.close().catch(() => {});
        audioContextRef.current = null;
        notify('چیزی نشنیدم؛ دوباره روی میکروفن بزن و بگو.');
      },
      onError: (code) => {
        // «چیزی نشنیدم» و «متوقف شد» خطا نیستند؛ همان ضبط روی سرور بررسی می‌شود.
        liveFailedRef.current = true;
        if (!['no-speech', 'aborted'].includes(code)) {
          notify(`تشخیص زندهٔ مرورگر جواب نداد (${code})؛ همین صدا روی سرور بررسی می‌شود.`);
        }
      },
    });
    recognizerRef.current = recognizer;
    try { recognizer.start(); setDictating(true); } catch { liveFailedRef.current = true; setDictating(true); }
  };

  const finishDictation = async () => {
    if (recognizerRef.current) { stopDictation(); return; }
    setDictating(false);
    await reviewRecordingOnServer();
  };
  /**
   * تسویه — کامل یا به‌اندازهٔ همان چیزی که واقعاً پرداخت شده.
   *
   * مشتری سی درصد می‌دهد و بقیه را ماه بعد؛ تا پیش از این چاره‌ای جز بستن کل
   * طلب نبود و ماندهٔ واقعی از دفتر گم می‌شد.
   */
  const settle = async (item, partial = false) => {
    const remaining = item.remaining ?? item.amount;
    let amount;
    if (partial) {
      const answer = await askText(`چقدر از «${item.title}» پرداخت شد؟ مانده ${formatAmount(remaining)} ${unitLabel()} است.`, String(remaining), { numeric: true, confirmLabel: 'ثبت پرداخت' });
      if (!answer) return;
      amount = Number(String(answer).replace(/[^\d]/g, ''));
      if (!amount) { notify('مبلغ تسویه خوانده نشد.'); return; }
    }
    if (!partial && !await askConfirm(`«${item.title}» به مبلغ ${formatAmount(remaining)} ${unitLabel()} تسویه شود؟ تراکنش آن در دفتر ثبت می‌شود.`, { confirmLabel: 'تسویه' })) return;
    try {
      const result = await api.settleObligation(item.id, partial ? { amount } : {});
      const left = result?.item?.remaining ?? 0;
      notify(left > 0 ? `${formatAmount(amount)} ${unitLabel()} تسویه شد؛ ${formatAmount(left)} ${unitLabel()} مانده.` : 'تسویه شد و تراکنش آن در دفتر ثبت شد.');
      load(); refresh();
    } catch (error) { notify(error.message); }
  };
  const field = 'tap mt-1 w-full rounded-lg border border-line bg-surface px-3 text-[13px] text-ink';
  const filterOptions = [['', 'همه'], ['receivable', 'طلب', counts.receivable], ['payable', 'بدهی', counts.payable], ['overdue', 'سررسید گذشته', counts.overdue]];
  return <section className="mt-5 space-y-5">
    {/* خلاصه یعنی فیلتر: هر خانه همان فیلتر فهرست پایین را می‌زند. */}
    {items.length > 0 && <div className="stat-strip" role="group" aria-label="خلاصهٔ طلب و بدهی باز">
      {[['receivable', 'طلب باز', summary.receivableCount, formatAmount(summary.receivable)],
        ['payable', 'بدهی باز', summary.payableCount, formatAmount(summary.payable)],
        ['overdue', 'سررسید گذشته', null, `${toPersianDigits(summary.overdueCount)} سند`]].map(([id, label, count, value]) =>
        <button key={id} type="button" aria-pressed={listFilter === id} onClick={() => setListFilter(listFilter === id ? '' : id)}>
          <span className="block text-[12px] text-muted">{label}{count != null && <span className="numbers"> {toPersianDigits(count)}</span>}</span>
          <b className={`numbers block${id === 'overdue' && summary.overdueCount ? ' text-expense' : ''}`}>{value}</b>
        </button>)}
    </div>}

    <form onSubmit={add} className="rounded-lg border border-line bg-surface p-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[13px] font-semibold">طلب یا بدهی تازه</h2>
        <div className="flex shrink-0 items-center gap-2">
          {/* تعریف شخص یک جا دارد: کارت حساب (با نوع، تلفن و پرسش نام مشابه). */}
          {onDefineContact && <button type="button" onClick={onDefineContact} className="tap rounded-lg border border-line bg-surface px-3 text-[12px] font-semibold hover:text-ink">تعریف شخص یا شرکت</button>}
          <button type="button" disabled={busyVoice} onClick={dictating ? finishDictation : toggleDictation} title="مثلاً: «حسن سه میلیون بدهکار شد»"
            className={`tap grid shrink-0 place-items-center rounded-lg border px-3 disabled:opacity-40 ${dictating ? 'border-expense bg-expense/10 text-expense' : 'border-line text-accent'}`} aria-label={dictating ? 'پایان گفتن' : 'گفتن طلب یا بدهی'}>
            {busyVoice ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-accent/30 border-t-accent" /> : <Mic size={19} aria-hidden="true" />}
          </button>
        </div>
      </div>
      <div aria-live="polite">
        {dictating && <p className="mt-2 text-[12px] font-semibold text-expense">در حال شنیدن… برای پایان، دوباره روی میکروفن بزنید.</p>}
        {busyVoice && <p className="mt-2 text-[12px] text-muted">صدا روی سرور بررسی می‌شود…</p>}
      </div>
      {heard && <blockquote className="mt-2 rounded-lg border border-line bg-paper px-3 py-2 text-[12px] leading-6 text-muted">«{heard}»</blockquote>}
      {draft.spokenName && <p className="mt-2 text-[12px] leading-5 text-muted">شخص «<span className="text-ink">{draft.spokenName}</span>» در دفتر نیست و با این ثبت ساخته می‌شود.</p>}
      {(draft.occurredAt || draft.dueAt) && <p className="mt-1 text-[12px] leading-5 text-muted">{draft.occurredAt && <>تاریخ ایجاد: <span className="text-ink">{persianDate(draft.occurredAt)}</span></>}{draft.occurredAt && draft.dueAt ? '، ' : ''}{draft.dueAt && <>سررسید: <span className="text-ink">{dueText(draft.dueAt)}</span></>}</p>}
      <div className="mt-3 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-[1.4fr_.9fr_minmax(6.5rem,.6fr)_1.2fr_.9fr_.9fr_auto]">
        <label className="block text-[12px] text-muted">عنوان
          <input required value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} placeholder="مثلاً طلب از حسن" className={field} />
        </label>
        <label className="block text-[12px] text-muted">مبلغ ({unitLabel()})
          <input required inputMode="numeric" value={draft.amount} onChange={(event) => setDraft({ ...draft, amount: event.target.value.replace(/\D/g, '') })} className={`numbers ${field}`} />
        </label>
        <label className="block text-[12px] text-muted">نوع
          <select value={draft.direction} onChange={(event) => setDraft({ ...draft, direction: event.target.value })} className={field}><option value="receivable">طلب</option><option value="payable">بدهی</option></select>
        </label>
        <div className="text-[12px] text-muted">شخص
          <SearchPicker className="mt-1" value={draft.contactId} onChange={(contactId) => setDraft({ ...draft, contactId })} options={contactOptions(contacts)} emptyLabel="بدون شخص" placeholder="جست‌وجوی نام شخص" ariaLabel="شخص" />
        </div>
        <label className="text-[12px] text-muted">تاریخ ایجاد<PersianDateInput direction="past" aria-label="تاریخ ایجاد" value={draft.occurredAt} onChange={(iso) => setDraft({ ...draft, occurredAt: iso })} /></label>
        <label className="text-[12px] text-muted">سررسید<PersianDateInput direction="future" aria-label="سررسید" value={draft.dueAt} onChange={(iso) => setDraft({ ...draft, dueAt: iso })} /></label>
        <button className="tap rounded-lg bg-accent px-4 text-[13px] font-semibold text-on-fill hover:bg-accent/90 active:brightness-90">ثبت طلب یا بدهی</button>
      </div>
    </form>

    <div>
      {items.length > 0 && <FacetSearch query={query} onQuery={setQuery} placeholder="جست‌وجوی عنوان یا نام شخص" label="جست‌وجوی طلب و بدهی"
        groups={[{ id: 'show', label: 'نمایش', value: listFilter, options: filterOptions }]} onSelect={(_group, value) => setListFilter(value)} />}
      {items.length > 0 && <ListCount view={view} noun="سند باز" />}
      {view.shown.length ? <div className="mt-2 overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="product-table w-full text-right text-[13px]">
          <caption className="sr-only">طلب و بدهی باز</caption>
          <thead><tr>
            <th className="w-[4.5rem] px-3">نوع</th>
            <th className="px-3">عنوان</th>
            <th className="hidden w-[11rem] px-3 md:table-cell">شخص</th>
            <th className="hidden w-[7rem] px-3 sm:table-cell">سررسید</th>
            <th className="w-[9rem] px-3 text-left">مانده ({unitLabel()})</th>
            <th className="w-[8.5rem] px-2"><span className="sr-only">تسویه</span></th>
          </tr></thead>
          <tbody>{view.shown.map((item) => {
            const hold = obligationHold(item);
            const overdue = OBLIGATION_FILTERS.overdue(item);
            return <tr key={item.id}>
              <td className="px-3 text-muted">{item.direction === 'receivable' ? 'طلب' : 'بدهی'}</td>
              <td className="max-w-0 px-3">
                <span className="flex min-w-0 items-center gap-2">
                  <span dir="auto" className="truncate" title={item.title}>{item.title}</span>
                  {hold && <span className="queue-stage tone-warn shrink-0" title={hold.hint}>{hold.label}<span className="sr-only">: {hold.hint}</span></span>}
                </span>
                <span className="mt-0.5 block truncate text-[12px] text-muted md:hidden">{[item.contactName, item.dueAt ? `سررسید ${dueText(item.dueAt)}` : ''].filter(Boolean).join('، ')}</span>
              </td>
              <td className="hidden truncate px-3 md:table-cell">{item.contactName || <span className="text-muted">—</span>}</td>
              <td className={`numbers hidden whitespace-nowrap px-3 sm:table-cell ${overdue ? 'text-expense' : 'text-muted'}`}>{item.dueAt ? <>{dueText(item.dueAt)}{overdue && <span className="sr-only">، گذشته</span>}</> : '—'}</td>
              <td className="whitespace-nowrap px-3 text-left"><span className="numbers">{formatAmount(openAmount(item))}</span>{item.paidAmount > 0 && <span className="block text-[12px] text-muted">از <span className="numbers">{formatAmount(item.amount)}</span></span>}</td>
              <td className="whitespace-nowrap px-2 text-left">
                <button type="button" disabled={Boolean(hold)} onClick={() => settle(item, true)} aria-label={`تسویهٔ بخشی از ${item.title}`} className="worklist-send">بخشی</button>{' '}
                <button type="button" disabled={Boolean(hold)} onClick={() => settle(item)} aria-label={`تسویهٔ کامل ${item.title}`} className="worklist-send">تسویه</button>
              </td>
            </tr>;
          })}</tbody>
        </table>
      </div> : <ListEmpty view={view} query={query} onClear={() => { setQuery(''); setListFilter(''); }} empty="طلب یا بدهی بازی نیست." />}
      <ShowMore view={view} />
    </div>
  </section>;
}
