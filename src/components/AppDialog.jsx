import { useEffect, useRef, useState } from 'react';
import { useSheetA11y } from './sheetA11y.js';

/**
 * جایگزین `window.confirm` و `window.prompt` (پروژهٔ دیزاین، ۲۲ آبان ۱۴۰۵).
 *
 * پنجره‌های خود مرورگر انگلیسی‌چین و چپ‌به‌راست‌اند، نام دامنه را بالایشان می‌نویسند، رنگ و قلم حساب‌یار
 * را ندارند، حداقل طول دلیل را نمی‌دانند و صفحه را قفل می‌کنند. ۳۱ جای برنامه از آن‌ها استفاده
 * می‌کرد. این پنجره همان سادگی را دارد — `await askConfirm(متن)` بله یا نه، و `await askText(متن،
 * پیش‌فرض)` متن یا null — ولی داخل خود برنامه، با Escape و تلهٔ فوکوس `useSheetA11y`، و با دکمهٔ
 * قرمز برای کار برگشت‌ناپذیر.
 *
 * `DialogHost` یک بار در App سوار می‌شود. پیش از سوار شدنش (آزمون یا صفحهٔ ورود) پنجرهٔ مرورگر
 * جایگزین است تا هیچ تأییدی بی‌صدا «بله» نشود.
 */
let enqueue = null;

const open = (dialog) => {
  if (!enqueue) {
    if (typeof window === 'undefined') return Promise.resolve(dialog.kind === 'confirm' ? false : null);
    return Promise.resolve(dialog.kind === 'confirm' ? window.confirm(dialog.message) : window.prompt(dialog.message, dialog.defaultValue || ''));
  }
  return new Promise((resolve) => enqueue({ ...dialog, resolve }));
};

/** بله یا نه. `danger` دکمه را قرمز می‌کند (حذف، برگرداندن، بستن دوره). */
export function askConfirm(message, { confirmLabel = 'تأیید', cancelLabel = 'انصراف', danger = false } = {}) {
  return open({ kind: 'confirm', message, confirmLabel, cancelLabel, danger });
}

/**
 * متن یا null (انصراف). `minLength` دکمه را تا رسیدن به آن طول خاموش نگه می‌دارد (دلیل‌ها)؛
 * `numeric` صفحه‌کلید عددی گوشی را باز می‌کند؛ `multiline` برای دلیل‌های بلند.
 */
export function askText(message, defaultValue = '', { confirmLabel = 'ثبت', cancelLabel = 'انصراف', minLength = 1, numeric = false, multiline = false, label = '' } = {}) {
  return open({ kind: 'text', message, defaultValue: defaultValue == null ? '' : String(defaultValue), confirmLabel, cancelLabel, minLength, numeric, multiline, label });
}

export function DialogHost() {
  const [queue, setQueue] = useState([]);
  useEffect(() => {
    enqueue = (dialog) => setQueue((current) => [...current, dialog]);
    return () => { enqueue = null; };
  }, []);
  const current = queue[0];
  if (!current) return null;
  const finish = (value) => {
    current.resolve(value);
    setQueue((list) => list.slice(1));
  };
  return <AppDialog key={queue.length + current.message} dialog={current} finish={finish} />;
}

function AppDialog({ dialog, finish }) {
  const [text, setText] = useState(dialog.defaultValue || '');
  const cancel = () => finish(dialog.kind === 'confirm' ? false : null);
  const ref = useSheetA11y(cancel);
  const cancelRef = useRef(null);
  // تأیید: فوکوس اول روی «انصراف» (پس از اینکه useSheetA11y نخستین کنترل را فوکوس کرد).
  useEffect(() => { if (dialog.kind === 'confirm') cancelRef.current?.focus(); }, [dialog.kind]);
  const tooShort = dialog.kind === 'text' && text.trim().length < dialog.minLength;
  const submit = (event) => {
    event?.preventDefault();
    if (dialog.kind === 'confirm') finish(true);
    else if (!tooShort) finish(text.trim());
  };
  const [title, ...rest] = String(dialog.message).split('\n').filter((line) => line.trim());
  const field = dialog.multiline
    ? <textarea value={text} onChange={(event) => setText(event.target.value)} rows={3} aria-label={dialog.label || title} className="app-dialog-input" />
    : <input value={text} onChange={(event) => setText(event.target.value)} inputMode={dialog.numeric ? 'numeric' : undefined} aria-label={dialog.label || title} className="app-dialog-input" />;
  return <div className="app-dialog-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) cancel(); }}>
    <form ref={ref} role={dialog.kind === 'confirm' ? 'alertdialog' : 'dialog'} aria-modal="true" aria-labelledby="app-dialog-title" onSubmit={submit} className="app-dialog">
      <p id="app-dialog-title" className="text-[15px] font-semibold leading-7">{title}</p>
      {rest.map((line, index) => <p key={index} className="mt-1 text-[13px] leading-6 text-muted">{line}</p>)}
      {dialog.kind === 'text' && <div className="mt-3">
        {field}
        {dialog.minLength > 1 && <p className="mt-1 text-[12px] text-muted" aria-live="polite">{tooShort ? `دست‌کم ${dialog.minLength.toLocaleString('fa-IR')} نویسه` : ' '}</p>}
      </div>}
      {/* دکمهٔ اصلی سمت راست، مثل برگه‌های دیگر؛ فوکوس اول در تأیید روی «انصراف» است تا Enter ناخواسته کار برگشت‌ناپذیر نکند. */}
      <div className="mt-4 flex gap-2">
        <button type="submit" disabled={tooShort} className={`app-dialog-ok ${dialog.danger ? 'is-danger' : ''}`}>{dialog.confirmLabel}</button>
        <button ref={cancelRef} type="button" onClick={cancel} className="app-dialog-cancel">{dialog.cancelLabel}</button>
      </div>
    </form>
  </div>;
}
