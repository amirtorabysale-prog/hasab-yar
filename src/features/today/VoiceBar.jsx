import { Mic, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { todayComposerState } from '../../lib/todayExperience.js';
import { formatAmount, persianDate, toPersianDigits, unitLabel } from '../../lib/format.js';
import { describeVoiceAvailability, pointerReleaseAction, voicePathLabel } from '../../lib/voiceStatus.js';
import { liveSpeechSupported } from '../../lib/liveSpeech.js';

/** برچسب وضعیت ثبت: کوتاه، برای اعلام زنده به صفحه‌خوان و نشان کنار نوار. */
export const composerLabels = {
  ready: ['آماده', 'یک اتفاق مالی را بگو یا بنویس'],
  listening: ['در حال شنیدن', 'هم‌زمان متن و عدد را می‌سازم'],
  typing: ['در حال نوشتن', 'جمله را کامل کن تا بررسی شود'],
  review: ['بازبینی', 'پیش از ثبت، عدد و دسته را تأیید کن'],
  success: ['ثبت شد', 'تا چند ثانیه می‌توانی برگردانی'],
};

/**
 * نوار ثابت ثبت گفتاری (پروژهٔ دیزاین، تصمیم ۵ از principles.md، ۲۲ آبان ۱۴۰۵).
 *
 * ثبت گفتاری دیگر وسط صفحهٔ «امروز» نیست؛ نوار باریکی پایین همهٔ صفحه‌هاست تا حسابدار از صف
 * بررسی، اشخاص یا هر جای دیگر بی‌جابه‌جایی بگوید یا بنویسد. وضعیت ضبط در App است
 * (useVoiceCapture) و برگهٔ تأیید هم سراسری است؛ این نوار فقط نمایش را جابه‌جا کرده و رفتن به
 * صفحهٔ دیگر ضبط را قطع نمی‌کند. رفتار دکمهٔ ضبط عیناً همان قبلی است: یک لمس شروع و لمس دوم
 * پایان، یا نگه‌داشتن و رها کردن؛ Space نگه‌داشتنی و Enter شروع و پایان.
 */
export function VoiceBar({ manualText, setManualText, parseManual, recordState, beginRecording, stopRecording, cancelProcessing, levels, liveTranscript, liveVoiceNote, livePreview, fastVoiceAvailable, voicePath, voiceSystemStatus, reviewing = false, savedRecently = false, voiceQuota = null, monthLabel = '', monthEndsAt = '', showDiagnostics = false }) {
  const composerState = todayComposerState({ recordState, manualText, reviewing, savedRecently });
  const recording = recordState === 'recording';
  const processing = recordState === 'processing';
  const requesting = recordState === 'requesting';
  const finalizing = recordState === 'finalizing';
  const active = recording || processing || requesting || finalizing;
  const inputRef = useRef(null);

  // «/» از هر جای صفحه (نه وسط نوشتن) جعبهٔ نوار را فوکوس می‌کند؛ همان میان‌بر جست‌وجوی Linear و GitHub.
  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      event.preventDefault();
      inputRef.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const quotaNote = voiceQuota && (voiceQuota.exhausted || voiceQuota.nearLimit)
    ? voiceQuota.exhausted
      ? <>سهمیهٔ پردازش صوت هوشمند {monthLabel || 'این ماه'} تمام شد. تایپ زندهٔ Chrome و ثبت دستی کار می‌کنند{monthEndsAt ? `؛ سهمیهٔ تازه از ${persianDate(monthEndsAt)}` : ''}.</>
      : <><span className="numbers">{toPersianDigits(voiceQuota.remaining)}</span> پردازش صوت هوشمند تا پایان {monthLabel || 'این ماه'} مانده است.</>
    : null;
  const availability = !showDiagnostics || active ? [] : voiceSystemStatus
    ? describeVoiceAvailability(voiceSystemStatus, { browserSupported: liveSpeechSupported() })
    : [];

  return (
    <section className={`voice-bar voice-state-${composerState}`} aria-label="ثبت رویداد">
      {quotaNote && <p className={`voice-bar-note ${voiceQuota.exhausted ? 'text-expense' : ''}`}>{quotaNote}</p>}
      {active && <div className="voice-bar-live" aria-live="polite">
        <p className="text-[12px] text-muted">
          {recording ? (fastVoiceAvailable ? 'در حال ضبط زنده — دوباره لمس کن یا اگر نگه داشته‌ای، رها کن' : 'در حال ضبط — دوباره لمس کن تا تمام شود')
            : processing ? 'صدای ضبط‌شده در حال تبدیل به متن است…' : finalizing ? 'در حال نهایی‌کردن عدد…' : 'میکروفن در حال فعال‌شدن است…'}
          {showDiagnostics && <span className="ms-2">· {voicePathLabel(voicePath)}</span>}
        </p>
        {(recording || finalizing) && liveTranscript && <p className="mt-1 truncate text-[14px]">شنیدم: «{liveTranscript}»</p>}
        {(recording || finalizing) && livePreview.length > 0 && <p className="numbers mt-0.5 text-[16px] font-semibold">{livePreview.map((item) => formatAmount(item.amount)).join(' + ')} <span className="text-[12px] font-normal text-muted">{unitLabel()}</span></p>}
        {(recording || finalizing) && liveVoiceNote && <p role="status" className="mt-1 text-[13px] text-expense">{liveVoiceNote}</p>}
        <div aria-hidden="true" className={`voice-bar-levels ${recording ? 'is-on' : ''}`}>
          {levels.map((level, index) => <span key={index} style={{ height: level }} />)}
        </div>
      </div>}
      {availability.length > 0 && <p className="voice-bar-note">{availability.map((item) => item.label).join(' · ')}</p>}
      <div className="voice-bar-row">
        <RecordButton state={recordState} start={beginRecording} stop={stopRecording} cancel={cancelProcessing} />
        <form onSubmit={parseManual} className="flex min-w-0 flex-1 items-center gap-2">
          <label htmlFor="manual-entry" className="sr-only">ورود دستی</label>
          <input ref={inputRef} id="manual-entry" value={manualText} onChange={(event) => setManualText(event.target.value)}
            placeholder="بگو یا بنویس؛ مثلاً ۵۰۰ هزار تومان خرید کردم" autoComplete="off"
            className="voice-bar-input" />
          <button disabled={!manualText.trim() || ['processing', 'finalizing'].includes(recordState)} className="voice-bar-submit">بررسی</button>
        </form>
        <span aria-live="polite" className="voice-bar-status page-header-status">{composerLabels[composerState][0]}</span>
      </div>
      {processing && <button type="button" onClick={cancelProcessing} className="tap mt-1 px-2 text-[13px] font-semibold text-expense">لغو پردازش</button>}
    </section>
  );
}

/** دکمهٔ ضبط؛ رفتار لمس، نگه‌داشتن و صفحه‌کلید عیناً همان Recorder قبلی صفحهٔ «امروز» است. */
function RecordButton({ state, start, stop, cancel }) {
  const recording = state === 'recording';
  const processing = state === 'processing';
  const requesting = state === 'requesting';
  const finalizing = state === 'finalizing';
  const pointerRef = useRef({ action: '', startedAt: 0 });
  const press = (event) => {
    if (processing || finalizing || requesting) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    if (recording) {
      pointerRef.current = { action: 'stopped', startedAt: Date.now() };
      stop();
      return;
    }
    pointerRef.current = { action: 'started', startedAt: Date.now() };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    start();
  };
  const release = (event) => {
    event?.preventDefault?.();
    const gesture = pointerRef.current;
    pointerRef.current = { action: '', startedAt: 0 };
    if (event?.currentTarget?.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (gesture.action === 'started' && pointerReleaseAction(Date.now() - gesture.startedAt) === 'stop') stop();
  };
  const cancelPointer = (event) => {
    event?.preventDefault?.();
    const started = pointerRef.current.action === 'started';
    pointerRef.current = { action: '', startedAt: 0 };
    if (started) stop();
  };
  const keyDown = (event) => {
    if (![' ', 'Enter'].includes(event.key) || event.repeat || processing || finalizing || requesting) return;
    event.preventDefault();
    if (event.key === 'Enter' && recording) stop();
    else start();
  };
  const keyUp = (event) => {
    if (event.key !== ' ') return;
    event.preventDefault();
    stop();
  };
  return (
    <button
      type="button" aria-pressed={recording} aria-label={processing ? 'لغو پردازش' : recording ? 'پایان ضبط' : 'شروع ضبط صوتی'} disabled={finalizing}
      title="یک‌بار لمس کن و صحبت کن؛ یا نگه دار و برای پایان رها کن"
      onClick={processing ? cancel : undefined}
      onPointerDown={press} onPointerUp={release} onPointerCancel={cancelPointer}
      onKeyDown={keyDown} onKeyUp={keyUp}
      onContextMenu={(event) => event.preventDefault()} onDragStart={(event) => event.preventDefault()}
      className={`voice-bar-mic ${recording ? 'is-recording' : processing ? 'is-processing' : ''}`}
    >
      {processing ? <X size={20} /> : requesting || finalizing ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-on-fill/35 border-t-white" /> : <Mic size={20} fill="currentColor" strokeWidth={1.8} />}
    </button>
  );
}
