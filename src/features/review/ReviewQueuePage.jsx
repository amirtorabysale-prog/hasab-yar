import { ReviewAssistant } from './ReviewAssistant.jsx';
import { UnderstandingPolicyBox } from '../understanding/UnderstandingSheet.jsx';
import { UnidentifiedFundsPanel } from './UnidentifiedFundsPanel.jsx';
import { TopicPromotionsCard } from './TopicPromotionsCard.jsx';
import { AlertCircle, ChevronLeft } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ConfidencePanel } from '../capture/CaptureSheets.jsx';
import { EntryTable } from './ReviewEntry.jsx';
import { PATHS, ROLE_LABELS, reasonsOf, reviewCase, reviewPath } from './reviewCase.js';
import { AuditTick, AuditTickMark } from '../../components/AuditTick.jsx';
import { api } from '../../lib/api.js';
import { formatAmount, persianDate, toPersianDigits, unitLabel } from '../../lib/format.js';
import { DecisionQuestionCard, questionCardKey } from '../../components/DecisionQuestionCard.jsx';
import { periodKeyLabel } from '../../components/RecognitionNote.jsx';
import { PersianDateInput } from '../../components/common.jsx';
import { SearchPicker, ledgerAccountOptions } from '../../components/LongList.jsx';
import { useStickyState } from '../../lib/stickyState.js';


/**
 * ثبتِ دستیِ سطرهای سند برای گفتهٔ چندمبلغی، وقتی حسابدار بی‌پیشنهادِ AI جلو می‌رود.
 * مسیرِ دوم است و پشتِ «یا: ثبت دستی سطرها» می‌ماند؛ مسیرِ اول «تحلیل کن» است.
 */
function ReviewedCompositeEditor({ item, ai, onSaved, notify }) {
  const [open, setOpen] = useState(false);
  const [accounts, setAccounts] = useState([]);
  const [analytics, setAnalytics] = useState([]);
  const [costCenters, setCostCenters] = useState([]);
  const [lines, setLines] = useState([{ accountId: '', debit: '', credit: '', analyticId: '', costCenterId: '' }, { accountId: '', debit: '', credit: '', analyticId: '', costCenterId: '' }]);
  const [reason, setReason] = useState('');
  const [aiAccepted, setAiAccepted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // استرداد قرارداد دوره‌دار: سرور می‌پرسد کدام قرارداد، تمام شد یا ادامه دارد، و از کی.
  // جواب همین‌جا انتخاب می‌شود و با همان سطرها دوباره فرستاده می‌شود.
  const [contractQuestion, setContractQuestion] = useState(null);
  const [contract, setContract] = useState({});
  const digits = (value) => String(value ?? '').replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))).replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replace(/[,،\s]/g, '');
  const updateLine = (index, patch) => setLines((current) => current.map((line, position) => position === index ? { ...line, ...patch } : line));
  const openEditor = async () => {
    if (open) { setOpen(false); return; }
    try {
      const [ledger, chart] = await Promise.all([api.accountingAccounts(), api.chartOverview()]);
      setAccounts(ledger.items.filter((account) => account.active));
      setAnalytics((chart.analytics || []).filter((analytic) => analytic.active));
      setCostCenters((chart.costCenters || []).filter((center) => center.active));
      setOpen(true);
    } catch (failure) { notify(failure.message); }
  };
  const useSuggestion = () => {
    if (ai?.state !== 'proposed' || ai.missingFacts?.length) return;
    setLines(ai.lines.map((line) => ({ accountId: '', debit: line.debit || '', credit: line.credit || '', analyticId: '', costCenterId: '' })));
    setAiAccepted(true);
  };
  const submit = async (contractAnswer = contract) => {
    setError('');
    const parsed = lines.map((line) => ({ accountId: line.accountId, debit: Number(digits(line.debit || 0)), credit: Number(digits(line.credit || 0)), analyticId: line.analyticId || null, costCenterId: line.costCenterId || null }));
    if (reason.trim().length < 8 || parsed.some((line) => !line.accountId || !Number.isSafeInteger(line.debit) || !Number.isSafeInteger(line.credit))) {
      setError('برای هر سطر حساب و مبلغ معتبر، و برای سند دلیل حداقل هشت نویسه‌ای وارد کن.'); return;
    }
    setSaving(true);
    try {
      await api.reviewedJournal(item.id, { lines: parsed, reason: reason.trim(), proposalId: ai?.state === 'proposed' ? ai.id : '', aiAccepted, ...contractAnswer });
      setContractQuestion(null);
      notify('سند بررسی‌شده با ردپای تصمیم حسابدار ثبت شد.');
      await onSaved();
    } catch (failure) {
      if (String(failure.question?.id || '').startsWith('contract.')) setContractQuestion({ ...failure.question, candidates: failure.candidates || [] });
      else setError(failure.message);
    }
    setSaving(false);
  };
  return <div className="mt-2 rounded-lg border border-accent/40 bg-accent/5 p-3 text-[12px]">
    <button onClick={openEditor} className="tap font-bold text-accent">{open ? 'بستن ثبت بررسی‌شده' : 'تعیین سطرهای قطعی و ثبت توسط حسابدار'}</button>
    {open && <div className="mt-2 space-y-2">
      <p className="text-muted">مبلغ بالای کارت فقط مرجع است. هر سطر سند و حسابش را از متن کامل تعیین کن؛ سند متوازن و دورهٔ باز الزامی است.</p>
      {item.event?.utterance && <blockquote className="rounded border border-line bg-paper p-2">«{item.event.utterance}»</blockquote>}
      {ai?.state === 'proposed' && <button disabled={saving || ai.missingFacts?.length > 0} onClick={useSuggestion} className="tap rounded border border-accent px-2 py-1 text-accent disabled:opacity-40">برداشتن مبالغ پیشنهاد AI برای بازبینی</button>}
      {lines.map((line, index) => <div key={index} className="flex flex-wrap gap-1.5">
        <SearchPicker className="min-w-[160px] flex-1" ariaLabel={`حساب سطر ${index + 1}`} value={line.accountId} onChange={(accountId) => {
          const selected = accounts.find((account) => account.id === accountId);
          const analytic = analytics.find((entry) => entry.sourceKind === 'contact' && entry.sourceKey === selected?.sourceKey);
          updateLine(index, { accountId, analyticId: analytic?.id || '' });
        }} options={ledgerAccountOptions(accounts)} emptyLabel={`انتخاب سرفصل سطر ${toPersianDigits(index + 1)}`} placeholder="کد یا نام سرفصل" />
        <input aria-label={`بدهکار سطر ${index + 1} به ${unitLabel()}`} inputMode="numeric" placeholder={`بدهکار (${unitLabel()})`} value={line.debit} onChange={(event) => updateLine(index, { debit: event.target.value, credit: '' })} className="w-32 rounded border border-line bg-paper p-2" />
        <input aria-label={`بستانکار سطر ${index + 1} به ${unitLabel()}`} inputMode="numeric" placeholder={`بستانکار (${unitLabel()})`} value={line.credit} onChange={(event) => updateLine(index, { credit: event.target.value, debit: '' })} className="w-32 rounded border border-line bg-paper p-2" />
        <select aria-label={`تفصیلی سطر ${index + 1}`} value={line.analyticId || ''} onChange={(event) => updateLine(index, { analyticId: event.target.value })} className="min-w-[110px] rounded border border-line bg-paper p-2">
          <option value="">بدون تفصیلی</option>
          {analytics.map((analytic) => <option key={analytic.id} value={analytic.id}>{analytic.code} · {analytic.name}</option>)}
        </select>
        <select aria-label={`مرکز هزینه سطر ${index + 1}`} value={line.costCenterId || ''} onChange={(event) => updateLine(index, { costCenterId: event.target.value })} className="min-w-[110px] rounded border border-line bg-paper p-2">
          <option value="">بدون مرکز هزینه</option>
          {costCenters.map((center) => <option key={center.id} value={center.id}>{center.code} · {center.name}</option>)}
        </select>
        {lines.length > 2 && <button onClick={() => setLines((current) => current.filter((_, position) => position !== index))} className="tap px-2 text-expense">حذف</button>}
      </div>)}
      {lines.length < 12 && <button onClick={() => setLines((current) => [...current, { accountId: '', debit: '', credit: '', analyticId: '', costCenterId: '' }])} className="tap rounded border border-line px-2 py-1 hover:bg-paper hover:text-ink">افزودن سطر</button>}
      {ai?.state === 'proposed' && <label className="flex items-center gap-2"><input type="checkbox" checked={aiAccepted} disabled={ai.missingFacts?.length > 0} onChange={(event) => setAiAccepted(event.target.checked)} />مبالغ پیشنهاد AI را پس از انتخاب حساب‌ها تأیید می‌کنم؛ در صورت اصلاح، دلیل را می‌نویسم.</label>}
      <textarea aria-label="دلیل و مبنای ثبت حسابدار" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="مبنای حسابداری و اطلاعات بررسی‌شده" className="w-full rounded border border-line bg-paper p-2" rows={2} />
      {error && <p role="alert" className="text-expense">{error}</p>}
      {contractQuestion && <ContractAnswer question={contractQuestion} disabled={saving} onAnswer={(patch) => { const next = { ...contract, ...patch }; setContract(next); submit(next); }} />}
      <button disabled={saving} onClick={() => submit()} className="tap rounded bg-accent px-3 py-1.5 font-bold text-on-fill disabled:opacity-40 hover:bg-accent/90 active:bg-accent/80">{saving ? 'در حال ثبت…' : 'ثبت سند قطعی با دلیل'}</button>
    </div>}
  </div>;
}

/** جواب سؤال‌های استرداد قرارداد: انتخاب قرارداد، پایان یا ادامه، و روز پایان. */
function ContractAnswer({ question, disabled, onAnswer }) {
  const [endedAt, setEndedAt] = useState('');
  const button = 'tap rounded border border-accent px-2 py-1 text-right text-accent disabled:opacity-40';
  return <div role="group" aria-label="جواب سؤال قرارداد" className="rounded border border-accent/40 bg-paper p-2">
    <p className="font-bold leading-6">{question.text}</p>
    {question.id === 'contract.reference' && <div className="mt-1 flex flex-col gap-1">
      {question.candidates.map((candidate) => <button key={candidate.eventId} disabled={disabled} onClick={() => onAnswer({ contractEventId: candidate.eventId })} className={button}>
        {candidate.documentNumber ? `سند ${toPersianDigits(candidate.documentNumber)} — ` : ''}{candidate.occurredAt ? persianDate(candidate.occurredAt) : ''} — {formatAmount(candidate.amount)} {unitLabel()} (شناسایی‌نشده: {formatAmount(candidate.remaining)})
      </button>)}
    </div>}
    {question.id === 'contract.ended' && <div className="mt-1 flex flex-wrap gap-1">
      <button disabled={disabled} onClick={() => onAnswer({ contractEnded: true })} className={button}>قرارداد تمام شد (فسخ یا تخلیه)</button>
      <button disabled={disabled} onClick={() => onAnswer({ contractEnded: false })} className={button}>قرارداد با مبلغ کمتر ادامه دارد</button>
    </div>}
    {question.id === 'contract.end-date' && <div className="mt-1 flex flex-wrap items-center gap-1">
      <PersianDateInput aria-label="تاریخ پایان" value={endedAt} onChange={setEndedAt} />
      <button disabled={disabled || !endedAt} onClick={() => onAnswer({ contractEndedAt: endedAt })} className={button}>ثبت با این روز پایان</button>
    </div>}
  </div>;
}

/**
 * برچسب موضوعیِ رویدادِ در صف — ورودیِ برچسب برای موتور تکرار.
 *
 * طرح ترکیبی: موضوعِ ثبت («کلید برق») دسته نمی‌شود؛ برچسب می‌شود. حسابدار
 * همین‌جا برچسب می‌گذارد و بعد از تأیید، روی سطرِ دسته تفصیلی می‌نشیند. وقتی
 * همین برچسب در ماه تکرار شد، کارت پیشنهاد ارتقا در همین صفحه بالای ظاهر می‌شود.
 */
function TopicLabelField({ item, notify }) {
  const current = item.event?.topicLabel || '';
  const [draft, setDraft] = useState(current);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setDraft(item.event?.topicLabel || ''); }, [item.id, item.event?.topicLabel]);
  if (!item.event?.id) return null;
  const save = async () => {
    if ((draft || '').trim() === current.trim()) return;
    setBusy(true);
    try { await api.setEventTopicLabel(item.id, draft.trim()); notify('برچسب موضوعی ثبت شد؛ روی سطر دسته تفصیلی می‌نشیند.'); }
    catch (error) { notify(error.message); }
    setBusy(false);
  };
  return <div className="mt-2 flex flex-wrap items-center gap-1.5">
    <label htmlFor={`topic-${item.id}`} className="text-[11px] font-bold text-muted">برچسب موضوع (بابت چه بود؟)</label>
    <input id={`topic-${item.id}`} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="مثلاً کلید برق" className="min-w-0 flex-1 rounded border border-line bg-paper px-2 py-1 text-[12px]" />
    <button disabled={busy || draft.trim() === current.trim()} onClick={save} className="tap rounded border border-accent px-2 py-1 text-[11px] font-bold text-accent disabled:opacity-40">ثبت برچسب</button>
  </div>;
}

/** سند پیشنهادی در یک خط: حساب‌های بدهکار ← حساب‌های بستانکار. همان «پیشنهاد سیستم کنار مقدار» الگوی Ramp. */
const MANUAL_ONLY_REASON = /هیچ ثبت خودکاری/;
const lineName = (line) => line.accountName || line.label || ROLE_LABELS[line.role] || line.role || '';
export function entrySummary(lines = []) {
  const side = (key) => [...new Set(lines.filter((line) => Number(line[key]) > 0).map(lineName).filter(Boolean))].join('، ');
  const debit = side('debit'), credit = side('credit');
  return debit && credit ? `${debit} ← ${credit}` : debit || credit;
}

/**
 * بدنهٔ بازشدهٔ یک موردِ صف: جملهٔ کامل، «چرا در صف است؟» و فقط یک قدمِ بعدی.
 *
 * بازطراحی پس از بازخورد مالک محصول (۲۹ مهر ۱۴۰۵): دلیل بالای کار است و مسیر یکی از سه
 * تاست (`reviewCase`): سؤال کارتی، تحلیل، یا تأییدِ سندِ آماده. رد و جزئیات پایین و آرام‌اند؛
 * هیچ پنجرهٔ `prompt` مرورگری باز نمی‌شود. از ۲۲ آبان ۱۴۰۵ این بدنه زیر سطر جدول باز می‌شود.
 */
function ReviewDetail({ item, kase, transcript, busy, ticked, override, onApprove, onReject, onAnswered, notify }) {
  const [details, setDetails] = useState(false);
  const [trail, setTrail] = useState(null);
  const [decision, setDecision] = useState(null);
  const [ai, setAi] = useState(item.aiProposal || null);
  const [rejecting, setRejecting] = useState(false), [reason, setReason] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [manual, setManual] = useState(false);
  const confidence = item.confidence || {};
  const question = decision?.decision?.question || null;

  // تصمیم فقط برای ردیف‌هایی خوانده می‌شود که واقعاً تصمیمی دارند. صف ممکن است
  // ده‌ها ردیف داشته باشد و اکثرشان از مسیر قدیمی آمده‌اند.
  useEffect(() => {
    if (!item.decisionId) return;
    api.eventDecision(item.id).then(setDecision).catch(() => setDecision(null));
  }, [item.id, item.decisionId]);

  useEffect(() => { setAi(item.aiProposal || null); }, [item.id, item.aiProposal?.id]);

  const answer = async (payload) => {
    try {
      await api.answerEvent(item.id, payload);
      await onAnswered?.();
    } catch (error) { notify?.(error.message); }
  };
  const openDetails = async () => {
    const next = !details;
    setDetails(next);
    if (next && !trail) {
      try { setTrail((await api.eventAudit(item.id)).items); }
      catch { setTrail([]); }
    }
  };

  return <div className="rq-step space-y-3 py-3" data-path={kase.path}>
    {transcript
      ? <blockquote dir="auto" aria-label="متن اصلی گفتهٔ کاربر" className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words text-[14px] leading-7 text-ink">«{transcript}»</blockquote>
      : <p className="text-[13px] text-muted">متن اصلی برای این مورد ذخیره نشده است.</p>}
    {item.event?.amountReferenceOnly && <p className="text-[12px] text-muted">بزرگ‌ترین مبلغِ گفته‌شده؛ مبلغ سند هنوز مشخص نیست.</p>}

    <div>
      <p className="text-[12px] font-semibold text-muted">چرا در صف است؟</p>
      <p className="mt-0.5 text-[14px] font-semibold leading-7">{kase.headline}</p>
      {kase.detail && <p className="mt-0.5 text-[13px] leading-6 text-muted">{kase.detail}</p>}
      {/* قدمِ بعدیِ سؤال و تحلیل، خودِ کارتِ پایین است؛ این‌جا تکرارش نمی‌کنیم. */}
      {kase.path === 'approve' && <p className="mt-1 text-[13px] leading-6">{kase.next}</p>}
    </div>

    {/* کلید: تصمیم + واقعیت پرسیده‌شده. ردیف با item.id کلید می‌خورد و بعد از
        جواب «شروع دوره» همان می‌ماند؛ بی‌این کلید متن تایپ‌شده برای «پایان دوره»
        هم فرستاده می‌شد. */}
    {kase.path === 'question' && question && <div className="rq-step"><DecisionQuestionCard key={questionCardKey(decision.decision.id || item.decisionId, question)} question={question} busy={busy} onAnswer={answer} /></div>}
    {kase.path === 'question' && !question && <p className="text-[13px] text-muted">در حال خواندن سؤال…</p>}

    {kase.path === 'analysis' && item.route === 'accountant-review' && <ReviewAssistant item={item} ai={ai} setAi={setAi} onSaved={onAnswered} notify={notify} busy={busy} />}
    {kase.path === 'analysis' && item.route !== 'accountant-review' && <p className="text-[13px] leading-6 text-muted">این مورد با تصمیم حسابدار کامل می‌شود؛ از «جزئیات» دلیلش را ببین.</p>}
    {item.event?.kind === 'review-placeholder' && <div>
      <button type="button" onClick={() => setManual(!manual)} aria-expanded={manual} className="tap text-[13px] font-semibold text-muted underline-offset-4 hover:underline">{manual ? 'بستن ثبت دستی سطرها' : 'یا: ثبت دستی سطرها توسط حسابدار'}</button>
      {manual && <ReviewedCompositeEditor item={item} ai={ai} onSaved={onAnswered} notify={notify} />}
    </div>}

    {kase.path === 'approve' && <div className="rq-step">
      <EntryTable lines={item.plan?.lines || []} title="سند نهایی" />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy} onClick={() => onApprove()} className="tap inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 text-[13px] font-semibold text-on-fill hover:bg-accent/90 disabled:opacity-40"><AuditTickMark size={17} done={ticked} />تأیید و ثبت سند</button>
      </div>
    </div>}
    {override && <div className="rq-step space-y-2 rounded-lg border border-warn/40 bg-warn-bg/50 p-3">
      <p className="text-[13px] font-semibold leading-6">{override}</p>
      <label className="block text-[13px] font-semibold">دلیل ثبت<textarea value={overrideReason} onChange={(event) => setOverrideReason(event.target.value)} rows={2} className="mt-1 block w-full rounded-lg border border-line bg-surface p-2.5 text-[14px] font-normal" /></label>
      <button type="button" disabled={busy || !overrideReason.trim()} onClick={() => onApprove(overrideReason.trim())} className="tap rounded-lg bg-accent px-4 text-[13px] font-semibold text-on-fill disabled:opacity-40">ثبت با همین دلیل</button>
    </div>}

    {/* برنامهٔ تخصیص، وقتی ساخته شده — همان چیزی که ثابت می‌کند مبلغ یک‌جا هزینه نشد. */}
    {decision?.schedule?.length > 0 && <p className="text-[13px] text-muted">
      برنامهٔ شناسایی: <span className="numbers">{toPersianDigits(decision.schedule.length)}</span> قلم ماهانه،
      از {decision.schedule[0].periodKey} تا {decision.schedule[decision.schedule.length - 1].periodKey}
    </p>}

    <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
      <button type="button" disabled={busy} onClick={() => setRejecting(!rejecting)} aria-expanded={rejecting} className="tap font-semibold text-expense disabled:opacity-40">رد این مورد</button>
      <button type="button" onClick={openDetails} aria-expanded={details} className="tap font-semibold text-muted">{details ? 'بستن جزئیات' : 'جزئیات'}</button>
    </footer>
    {rejecting && <div className="rq-step space-y-2">
      {/* رد کردن پاک کردن نیست: رویداد با دلیلش در تاریخچه می‌ماند. */}
      <label className="block text-[13px] font-semibold">دلیل رد این مورد<textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={2} className="mt-1 block w-full rounded-lg border border-line bg-surface p-2.5 text-[14px] font-normal" /></label>
      <button type="button" disabled={busy || !reason.trim()} onClick={() => onReject(item, reason.trim())} className="tap rounded-lg border border-expense px-3 text-[13px] font-semibold text-expense disabled:opacity-40">ثبت رد</button>
    </div>}
    {details && <div className="rq-step space-y-3">
      <TopicLabelField item={item} notify={notify} />
      <ConfidencePanel assessment={{ percent: confidence.percent ?? 0, fields: confidence.components || {}, reasons: confidence.reasons || [] }} />
      <div className="rounded-lg border border-line bg-surface p-3">
        <p className="text-[13px] font-semibold">تاریخچهٔ رویداد</p>
        {trail === null && <p className="mt-2 text-[13px] text-muted">در حال خواندن…</p>}
        {trail?.length === 0 && <p className="mt-2 text-[13px] text-muted">رویدادی ثبت نشده است.</p>}
        {trail?.map((entry, index) => <p key={`${entry.stage}-${index}`} className="mt-1.5 text-[13px] leading-6 text-muted">
          <b className="text-ink">{entry.stage}</b> · {persianDate(entry.createdAt)}
        </p>)}
      </div>
    </div>}
  </div>;
}

/**
 * یک سطرِ صف به الگوی Ramp: شرح، دلیل یا سند پیشنهادی، مرحله، تاریخ، مبلغ و تیک حسابرسی.
 * سندِ آماده با یک تیک در خود سطر ثبت می‌شود؛ هر کار دیگری با باز کردن سطر، زیر همان سطر.
 */
function QueueRow({ item, busy, leaving, open, onToggle, onApprove, onReject, onAnswered, notify }) {
  const kase = item.intake ? reviewCase({ intake: true }) : reviewCase(item);
  const [ticked, setTicked] = useState(false);
  const [override, setOverride] = useState('');
  const transcript = item.intake ? item.transcript || '' : item.originalTranscript || item.event?.utterance || item.event?.evidence || '';
  const suggestion = kase.path === 'approve' ? entrySummary(item.plan?.lines || []) : '';
  // سندِ آماده‌ای که موتور دربارهٔ آن هشدار دارد (مثلاً «حسابی برای بانک ملت تعریف نشده»): هشدار کنار سند پیشنهادی گم نمی‌شود.
  // «دفتر روی هیچ ثبت خودکاری است» تنظیم دفتر است، نه هشدار دربارهٔ همین سند.
  const warnings = suggestion ? reasonsOf(item).filter((reason) => !MANUAL_ONLY_REASON.test(reason)) : [];
  const caution = warnings.length ? (MANUAL_ONLY_REASON.test(kase.headline) ? warnings[0] : kase.headline) : '';
  const approve = async (withReason = '') => {
    setTicked(true);
    const result = await onApprove(item, withReason);
    if (result?.needReason) { setOverride(result.needReason); onToggle(true); }
    if (!result?.done) setTicked(false);
  };
  const rowClick = (event) => { if (!event.target.closest('button, a, input, textarea, select, label')) onToggle(); };
  const detailId = `queue-detail-${item.id}`;

  return <>
    <tr className={`queue-row${open ? ' is-open' : ''}${leaving ? ' rq-leaving' : ''}`} data-path={kase.path} onClick={rowClick}>
      <td className="queue-text">
        <button type="button" aria-expanded={open} aria-controls={detailId} onClick={() => onToggle()} className="queue-open">
          <ChevronLeft size={14} aria-hidden="true" className="queue-chevron" />
          <span dir="auto" className="truncate">{transcript || (item.intake ? 'درخواست پیگیری حسابدار' : 'بی‌متن')}</span>
        </button>
      </td>
      <td className="queue-reason hidden md:table-cell"><span className="flex min-w-0 items-center gap-1.5">
        {caution && <AlertCircle size={14} role="img" aria-hidden={false} className="shrink-0 text-warn" aria-label={caution}><title>{caution}</title></AlertCircle>}
        <span className="truncate" title={suggestion || kase.headline}>{suggestion || kase.headline}</span>
      </span></td>
      <td className="hidden whitespace-nowrap sm:table-cell"><span className={`queue-stage tone-${kase.tone}`}>{kase.badge}</span></td>
      <td className="numbers hidden whitespace-nowrap text-muted sm:table-cell">{item.occurredAt ? persianDate(item.occurredAt) : '—'}</td>
      <td className="numbers whitespace-nowrap text-left">{item.intake || !item.amount ? '—' : formatAmount(item.amount)}</td>
      <td className="queue-action">
        {kase.path === 'approve' && !override
          ? <AuditTick label="تأیید و ثبت سند" done={ticked} disabled={busy} onClick={() => approve()} />
          : null}
      </td>
    </tr>
    {open && <tr id={detailId} className="queue-detail">
      <td colSpan={6}>
        {item.intake
          ? <UnquantifiedReviewDetail item={item} kase={kase} notify={notify} onSaved={onAnswered} />
          : <ReviewDetail item={item} kase={kase} transcript={transcript} busy={busy} ticked={ticked} override={override}
            onApprove={approve} onReject={onReject} onAnswered={onAnswered} notify={notify} />}
      </td>
    </tr>}
  </>;
}

/**
 * صف بررسی حسابدار.
 *
 * این صفحه فقط رویدادهای «در انتظار» را نشان می‌دهد؛ یعنی چیزهایی که موتور
 * اطمینان جلوی ثبت خودکارشان را گرفته است. سند این‌ها هنوز زده نشده و تأیید
 * حسابدار همان لحظه سند را می‌زند.
 */
/**
 * تنظیم قوانین ثبت خودکار.
 *
 * کنار صف بررسی می‌نشیند چون همین اعداد تعیین می‌کنند چه چیزی وارد این صف
 * می‌شود؛ جای دیگری، حسابدار باید بین دو صفحه رفت‌وبرگشت کند تا اثر تغییرش را
 * ببیند.
 */
/**
 * حد سرمایه‌ای دارایی کم‌ارزش — سیاست مصوب همین دفتر.
 *
 * خالی یعنی تصویب نشده و صف حسابدار برای هر خرید تجهیز می‌پرسد. با عدد، خرید
 * زیر آن هزینه است و دارایی ثابتِ کمتر از آن ثبت نمی‌شود.
 */
function CapitalizationThresholdField({ value, busy, onSave }) {
  const [draft, setDraft] = useState(value ? String(value) : '');
  const digits = (text) => String(text || '').replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[^\d]/g, '');
  const next = digits(draft) ? Number(digits(draft)) : null;
  return <div className="rounded-lg border border-line bg-surface p-3">
    <p className="text-[12px] font-extrabold">حد سرمایه‌ای دارایی کم‌ارزش {value ? <span className="numbers">— {toPersianDigits(Number(value).toLocaleString('fa-IR'))} {unitLabel()}</span> : '— تصویب نشده'}</p>
    <p className="mt-1 text-xs leading-5 text-muted">خرید تجهیز و اموالِ کمتر از این مبلغ هزینهٔ دوره ثبت می‌شود و از آن به بالا دارایی ثابت. خالی بماند، برای هر خرید تجهیز سؤال پرسیده می‌شود.</p>
    <div className="mt-2 flex gap-2">
      <input inputMode="numeric" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="مثلاً ۲۰۰۰۰۰۰۰" aria-label={`حد سرمایه‌ای به ${unitLabel()}`} className="tap numbers min-w-0 flex-1 rounded-lg border border-line bg-paper px-3 text-[13px]" />
      <button disabled={busy || next === (value || null)} onClick={() => onSave(next)} className="tap rounded-lg border border-accent px-3 text-[12px] font-bold text-accent disabled:opacity-40">{next ? 'ثبت' : 'برداشتن'}</button>
    </div>
  </div>;
}

function AutomationPolicyPanel({ canManage, notify, onChanged }) {
  const [policy, setPolicy] = useState(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => { api.automationPolicy().then((result) => setPolicy(result.policy)).catch(() => setPolicy(null)); }, []);

  if (!policy) return null;
  const percent = (value) => toPersianDigits(Math.round(value * 100));

  const save = async (changes) => {
    setBusy(true);
    try {
      const result = await api.saveAutomationPolicy({ ...policy, ...changes });
      setPolicy(result.policy);
      notify('قانون ثبت خودکار به‌روز شد.');
      await onChanged?.();
    } catch (error) { notify(error.message); }
    setBusy(false);
  };

  const everythingReviewed = policy.manualOnly === true;

  return <section className="mt-4 rounded-xl border border-line bg-paper p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <p className="text-xs font-extrabold">قانون ثبت خودکار</p>
        <p className="mt-0.5 text-xs text-muted">
          {everythingReviewed
            ? 'الان هیچ ثبتی بدون تأیید وارد دفتر نمی‌شود.'
            : <>بالای <span className="numbers">{percent(policy.autoThreshold)}</span>٪ خودکار · از <span className="numbers">{percent(policy.confirmThreshold)}</span>٪ سؤال از کاربر · پایین‌تر، همین صف</>}
        </p>
      </div>
      {canManage && <button onClick={() => setOpen(!open)} className="tap rounded-lg border border-line bg-surface px-3 text-[12px] font-bold hover:bg-paper hover:text-ink">{open ? 'بستن' : 'تغییر'}</button>}
    </div>
    {!canManage && <p className="mt-2 text-xs text-muted">تغییر این قانون با نقش مدیر است.</p>}

    {open && canManage && <div className="mt-3 space-y-3 border-t border-line pt-3">
      {/*
        موتور تصمیم، دفتر‌به‌دفتر.
        روشن که باشد، پیش از نگاه به اطمینان، ماهیت رویداد سنجیده می‌شود: پرداختی
        که ممکن است پیش‌پرداخت باشد تا روشن نشدن دوره‌اش ثبت نمی‌شود و یک سؤال
        کوتاه می‌سازد. در پایلوت عمداً خاموش است.
      */}
      <div className={`rounded-lg border p-3 ${policy.engineV2 ? 'border-accent bg-accent/5' : 'border-line bg-surface'}`}>
        <p className="text-[12px] font-extrabold">تشخیص ماهیت رویداد {policy.engineV2 ? '— روشن' : '— خاموش'}</p>
        <p className="mt-1 text-xs leading-5 text-muted">
          به‌جای «هر پرداختی هزینه است»، اول می‌پرسد این رویداد از نظر اقتصادی چیست.
          اگر چیزی لازم باشد و ندانَد، یک سؤال کوتاه می‌پرسد و تا جواب نیامده ثبت نمی‌کند.
        </p>
        <button disabled={busy} onClick={() => save({ engineV2: !policy.engineV2 })}
          className={`tap mt-2 w-full rounded-lg border px-3 text-[12px] font-bold ${policy.engineV2 ? 'border-line bg-paper' : 'border-accent bg-accent text-on-fill'}`}>
          {policy.engineV2 ? 'خاموش کن' : 'روشن کن'}
        </button>

        {/*
          شادو مود زیر همان کادر می‌نشیند چون بدون موتور تصمیم بی‌معناست، و
          مهم‌ترین نکته‌اش همان جمله‌ای است که نوشته شده: دفتر دست نمی‌خورد.
          کسی که این را روشن می‌کند باید مطمئن باشد هیچ ریسکی ندارد، وگرنه
          روی دفتر واقعی روشنش نمی‌کند — و تنها جایی که این اندازه‌گیری ارزش
          دارد همان دفتر واقعی است.
        */}
        {policy.engineV2 && <div className="mt-3 border-t border-line pt-3">
          <p className="text-[12px] font-extrabold">ضبط بدون ثبت {policy.shadowMode ? '— روشن' : '— خاموش'}</p>
          <p className="mt-1 text-xs leading-5 text-muted">
            موتور برای هر ثبت نظرش را می‌دهد و ذخیره می‌کند، ولی سند همان‌طور که تا امروز می‌خورده می‌خورد.
            <b className="text-ink"> دفتر دست نمی‌خورد.</b> بعد می‌شود دید موتور کجا با تو اختلاف داشته.
          </p>
          <button disabled={busy} onClick={() => save({ shadowMode: !policy.shadowMode })}
            className={`tap mt-2 w-full rounded-lg border px-3 text-[12px] font-bold ${policy.shadowMode ? 'border-line bg-paper' : 'border-accent bg-accent/10 text-accent'}`}>
            {policy.shadowMode ? 'خاموش کن' : 'روشن کن'}
          </button>
        </div>}
        {policy.engineV2 && <UnderstandingPolicyBox policy={policy} busy={busy} save={save} />}
      </div>

      <CapitalizationThresholdField value={policy.capitalizationThreshold} busy={busy} onSave={(capitalizationThreshold) => save({ capitalizationThreshold })} />

      <button disabled={busy} onClick={() => save({ manualOnly: !everythingReviewed })}
        className={`tap w-full rounded-lg border px-3 text-[12px] font-bold ${everythingReviewed ? 'border-line bg-surface' : 'border-accent bg-accent/5 text-accent'}`}>
        {everythingReviewed ? 'برگرد به ثبت خودکار بالای ۹۵٪' : 'هیچ‌چیز بدون تأیید من ثبت نشود'}
      </button>

      {[['autoThreshold', 'آستانهٔ ثبت خودکار'], ['confirmThreshold', 'آستانهٔ سؤال از کاربر'], ['minimumAmountCertainty', 'حداقل اطمینان مبلغ']].map(([key, label]) =>
        <label key={key} className="block">
          <span className="text-xs font-bold text-muted">{label}</span>
          <span className="mt-1 flex items-center gap-2">
            <input
              type="range" min="0" max="100" step="1" disabled={busy}
              value={Math.round(policy[key] * 100)}
              onChange={(event) => setPolicy({ ...policy, [key]: Number(event.target.value) / 100 })}
              onMouseUp={(event) => save({ [key]: Number(event.target.value) / 100 })}
              onTouchEnd={(event) => save({ [key]: Number(event.target.value) / 100 })}
              className="flex-1"
            />
            <b className="numbers w-10 text-[12px]">{percent(policy[key])}٪</b>
          </span>
        </label>)}

      <label className="flex items-center gap-2 text-[12px]">
        <input type="checkbox" disabled={busy} checked={policy.allowAiOnlyAutoPost}
          onChange={(event) => save({ allowAiOnlyAutoPost: event.target.checked })} />
        برداشت مدل زبانی به‌تنهایی اجازهٔ ثبت خودکار داشته باشد
      </label>
      <p className="text-xs leading-5 text-muted">
        وقتی خاموش است، برداشتی که هیچ شاهد دیگری — پارسر محلی، تطبیق بانکی یا سابقهٔ پرونده — پشتش نباشد
        هرگز بی‌پرسش ثبت نمی‌شود.
      </p>
    </div>}
  </section>;
}

function UnquantifiedReviewDetail({ item, kase, notify, onSaved }) {
  const [reason, setReason] = useState('');
  const [journalEntryId, setJournalEntryId] = useState('');
  const [busy, setBusy] = useState(false);
  const resolve = async () => {
    setBusy(true);
    try { await api.resolveUnquantifiedReview(item.id, { reason, journalEntryId }); await onSaved(); }
    catch (error) { notify(error.message); }
    finally { setBusy(false); }
  };
  return <div className="rq-step space-y-3 py-3" data-path="intake">
    {item.transcript && <blockquote dir="auto" aria-label="متن اصلی گفتهٔ کاربر" className="whitespace-pre-wrap break-words text-[14px] leading-7 text-ink">«{item.transcript}»</blockquote>}
    <div>
      <p className="text-[12px] font-semibold text-muted">چرا در صف است؟</p>
      <p className="mt-0.5 text-[14px] font-semibold leading-7">{kase.headline} هیچ سند یا مبلغ فرضی ثبت نشده است.</p>
      <p className="mt-1 text-[13px] leading-6">{kase.next}</p>
    </div>
    <input className="w-full rounded-lg border border-line bg-surface p-2.5 text-[14px]" value={journalEntryId} onChange={e => setJournalEntryId(e.target.value)} placeholder="شناسه سند مرتبط، اگر اصلاح را ثبت کرده‌ای (اختیاری)" aria-label="شناسه سند مرتبط" />
    <textarea className="w-full rounded-lg border border-line bg-surface p-2.5 text-[14px]" value={reason} onChange={e => setReason(e.target.value)} placeholder="نتیجهٔ بررسی و دلیل بستن پرونده" aria-label="نتیجهٔ بررسی" rows={2} />
    <button disabled={busy || reason.trim().length < 8} onClick={resolve} className="tap rounded-lg bg-accent px-4 text-[13px] font-semibold text-on-fill disabled:opacity-40">ثبت نتیجه و بستن پرونده</button>
    <p className="text-[12px] text-muted">شناسهٔ پیگیری: {item.id}</p>
  </div>;
}

/**
 * خبرِ اقلام پیش‌پرداخت و پیش‌دریافت که سرور سر موعد خودکار ثبت کرد.
 *
 * مالک محصول خواست حسابدار «خبر» بگیرد، نه اینکه هر قسط را تأیید کند (۲۳ مهر ۱۴۰۵).
 * فقط خبرِ دیده‌نشده این‌جا می‌آید؛ تاریخچه و جزئیات هر قرارداد در بخش «پیش‌پرداخت و
 * پیش‌دریافت» دفتر مالی است.
 */
function RecognitionNotices({ notices, navigate, notify, onSeen }) {
  if (!notices.length) return null;
  const seen = async (periodKey) => {
    try { await api.seeRecognitionNotice(periodKey); await onSeen(); } catch (error) { notify(error.message); }
  };
  return <div className="mt-3 space-y-2 rounded-lg border border-accent/40 bg-accent/5 p-3 text-xs leading-6">
    <p className="font-extrabold text-accent">قسط‌های ماهانهٔ پیش‌پرداخت و پیش‌دریافت خودکار ثبت شد</p>
    {notices.map((notice) => <div key={notice.periodKey} className="flex flex-wrap items-center justify-between gap-2">
      <span>
        <b>{periodKeyLabel(notice.periodKey)}</b>: <span className="numbers">{toPersianDigits(notice.postedItems)}</span> قسط
        {notice.expenseAmount > 0 && <> · هزینه <span className="numbers">{formatAmount(notice.expenseAmount)}</span></>}
        {notice.incomeAmount > 0 && <> · درآمد <span className="numbers">{formatAmount(notice.incomeAmount)}</span></>} {unitLabel()}
      </span>
      <span className="flex gap-2">
        <button onClick={() => navigate?.('ledger', 'timing')} className="tap rounded-lg border border-line bg-surface px-3 font-bold hover:bg-paper hover:text-ink">جزئیات</button>
        <button onClick={() => seen(notice.periodKey)} className="tap rounded-lg border border-accent px-3 font-bold text-accent">دیدم</button>
      </span>
    </div>)}
  </div>;
}

export function ReviewQueuePage({ notify, access, navigate, refresh, section = '', tabs = null }) {
  // «تنظیم صف» زبانهٔ خودش است؛ صف کار هر روز بالای قاعده‌هایی که فقط گاهی عوض می‌شوند گم نمی‌شود.
  const policyView = section === 'policy';
  const [items, setItems] = useState(null);
  const [dnaSummary,setDnaSummary] = useState(null);
  const [notices, setNotices] = useState([]);
  const [busy, setBusy] = useState('');
  const [leaving, setLeaving] = useState('');
  const [stage, setStage] = useStickyState('reviewQueue.stage', 'all');
  const [openId, setOpenId] = useState('');

  const load = useCallback(async () => {
    try { const result=await api.reviewQueue();setItems(result.items);setDnaSummary(result.dnaSummary);setNotices(result.recognitionNotices || []);await refresh?.(); }
    catch (error) { notify(error.message); setItems([]); }
  }, [notify,refresh]);

  useEffect(() => { load(); }, [load]);

  // کارتِ تمام‌شده کوتاه محو می‌شود (۱۶۰ms) و بعد صف تازه خوانده می‌شود؛ پرشِ ناگهانیِ
  // فهرست نیست و فرایند هم کند نمی‌شود.
  const leave = async (item) => {
    setLeaving(item.id);
    await new Promise((resolve) => setTimeout(resolve, 170));
    await load();
    setLeaving('');
  };

  /** دلیلِ لازم برای ثبت (`EVENT_OVERRIDE_REASON_REQUIRED`) در خودِ کارت پرسیده می‌شود، نه با پنجرهٔ مرورگر. */
  const approve = async (item, reason = '') => {
    setBusy(item.id);
    try {
      await api.approveEvent(item.id, reason || undefined);
      notify(reason ? 'سند با دلیل ثبت شد.' : 'سند ثبت شد.');
      await leave(item);
      return { done: true };
    } catch (error) {
      if (error.code === 'EVENT_OVERRIDE_REASON_REQUIRED') return { needReason: error.message };
      notify(error.message);
      return null;
    } finally { setBusy(''); }
  };

  const reject = async (item, reason) => {
    setBusy(item.id);
    try { await api.rejectEvent(item.id, reason); notify('مورد رد شد و دلیلش ثبت شد.'); await leave(item); }
    catch (error) { notify(error.message); }
    setBusy('');
  };

  const counts = (items || []).reduce((total, item) => ({ ...total, [reviewPath(item)]: (total[reviewPath(item)] || 0) + 1 }), {});
  // مرحله‌ای که دیگر موردی ندارد (مثلاً آخرین سند آماده تأیید شد) به «همه» برمی‌گردد.
  const activeStage = stage !== 'all' && !counts[stage] ? 'all' : stage;
  const visible = (items || []).filter((item) => activeStage === 'all' || reviewPath(item) === activeStage);
  const toggle = (id, force) => setOpenId((current) => (force === true ? id : current === id ? '' : id));

  // ترتیب صفحه ترتیب کار حسابدار است: آنچه اقدام می‌خواهد بالا، تنظیم صف پایین.
  return <main className="mx-auto w-full max-w-[1240px] px-4 py-5">
    <div className="page-header">
      <h1>{policyView ? 'تنظیم صف' : 'صف بررسی'}</h1>
      {!policyView && items?.length > 0 && <span className="page-header-status numbers">{toPersianDigits(items.length)} مورد</span>}
    </div>

    {tabs}

    {!policyView && <>
    <RecognitionNotices notices={notices} navigate={navigate} notify={notify} onSeen={load} />

    <TopicPromotionsCard notify={notify} onChanged={refresh} canDecide={['owner', 'manager'].includes(access?.workspace?.role)} />

    <UnidentifiedFundsPanel notify={notify} />

    {/* مرحله‌های کار با شمار (الگوی Ramp): حسابدار اول سندهای آماده را با تیک می‌بندد، بعد سراغ سؤال و تحلیل می‌رود. */}
    {items?.length > 0 && <div role="group" aria-label="مرحلهٔ بررسی" className="queue-stages mt-4">
      {['all', 'approve', 'question', 'analysis', 'intake'].filter((path) => path === 'all' || counts[path]).map((path) =>
        <button key={path} type="button" aria-pressed={activeStage === path} onClick={() => { setStage(path); setOpenId(''); }}>
          {path === 'all' ? 'همه' : PATHS[path].badge}<span className="numbers">{toPersianDigits(path === 'all' ? items.length : counts[path])}</span>
        </button>)}
    </div>}

    <section className="mt-3 overflow-hidden rounded-lg border border-line bg-surface">
      {items === null && <p className="px-4 py-6 text-sm text-muted">در حال خواندن صف…</p>}
      {items?.length === 0 && <p className="px-4 py-6 text-sm text-muted">چیزی در صف بررسی نمانده است.</p>}
      {items?.length > 0 && <table className="queue-table w-full table-fixed text-right text-[13px]">
        <caption className="sr-only">موردهای صف بررسی</caption>
        <thead><tr>
          <th className="px-3">شرح</th>
          <th className="hidden w-[30%] px-3 md:table-cell">دلیل یا سند پیشنهادی</th>
          <th className="hidden w-[8.5rem] px-3 sm:table-cell">مرحله</th>
          <th className="hidden w-[6.5rem] px-3 sm:table-cell">تاریخ</th>
          <th className="w-[8rem] px-3 text-left">مبلغ ({unitLabel()})</th>
          <th className="w-12 px-2"><span className="sr-only">تأیید</span></th>
        </tr></thead>
        <tbody>
          {visible.map((item) => <QueueRow key={item.id} item={item} busy={busy === item.id} leaving={leaving === item.id} open={openId === item.id}
            onToggle={(force) => toggle(item.id, force)} onApprove={approve} onReject={reject} onAnswered={load} notify={notify} />)}
        </tbody>
      </table>}
    </section>

    </>}

    {policyView && <>
    {dnaSummary && <p className="mt-2 rounded-xl border border-line bg-surface p-3 text-xs leading-6"><b>DNA حسابداری همین شرکت</b> · {toPersianDigits(dnaSummary.accepted)} پیشنهاد تأییدشده · {toPersianDigits(dnaSummary.rejected)} اصلاح با دلیل · {toPersianDigits(dnaSummary.messages)} پیام حسابدار. تصمیم‌های شما در پیشنهادهای مرتبط بعدی استفاده می‌شوند.</p>}
    <div id="automation-policy" className="scroll-mt-20"><AutomationPolicyPanel canManage={['owner', 'manager'].includes(access?.workspace?.role)} notify={notify} onChanged={load} /></div>
    </>}
  </main>;
}

