import { useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api.js';
import { useSheetA11y } from '../../components/sheetA11y.js';

// شرایط استفاده: متن (LegalDocument)، برگهٔ پذیرش پیش از کار (LegalGate) و نمای تنظیمات (LegalPanel).
// تا متن منتشر نشده، سرور به کاربر عادی سندی نمی‌دهد و هیچ‌کدام از این‌ها چیزی نشان نمی‌دهند؛
// مدیر سامانه پیش‌نویس و فهرست آنچه جلوی انتشار را گرفته می‌بیند.

export function LegalDocument({ document }) {
  const { business } = document;
  const contact = [business.supportEmail, business.supportPhone].filter(Boolean).join(' · ');
  return <div className="space-y-5 text-[13px] leading-7">
    {document.sections.map((section) => <section key={section.id}>
      <h3 className="font-extrabold">{section.title}{section.needsLegalReview ? <span className="mr-2 rounded bg-expense/10 px-2 py-0.5 text-xs font-bold text-expense">نیازمند نظر حقوقی</span> : null}</h3>
      {section.body.map((paragraph) => <p key={paragraph} className="mt-1 text-muted">{paragraph}</p>)}
    </section>)}
    <section>
      <h3 className="font-extrabold">ارائه‌دهنده و تماس</h3>
      <p className="mt-1 text-muted">{business.legalName || 'نام حقوقی هنوز ثبت نشده است.'}{business.registrationId ? ` · ${business.registrationId}` : ''}</p>
      {business.address ? <p className="text-muted">{business.address}</p> : null}
      <p className="text-muted" dir={contact ? 'ltr' : undefined}>{contact || 'راه تماس هنوز ثبت نشده است.'}</p>
    </section>
    <p className="numbers text-xs text-muted">نسخهٔ {document.version}</p>
  </div>;
}

/** برگهٔ پذیرش: تا نسخهٔ جاری پذیرفته نشود، برنامه پشت آن می‌ماند. «خروج» همیشه دیده می‌شود. */
export function LegalGate({ onLogout, notify }) {
  const [state, setState] = useState(null);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const heading = useRef(null);
  // تلهٔ فوکوس بی Escape: پذیرش اجباری است و راه بیرونش دکمهٔ «نمی‌پذیرم، خروج» است. پیش از این
  // Tab از برگه بیرون می‌رفت و به برنامهٔ پوشیده پشتش می‌رسید (WCAG 2.4.3، 2.4.11).
  const sheetRef = useSheetA11y(null);

  useEffect(() => {
    let cancelled = false;
    api.legal().then((result) => { if (!cancelled) setState(result); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);
  const required = Boolean(state?.status?.required && state.document);
  useEffect(() => { if (required) heading.current?.focus(); }, [required]);
  if (!required) return null;

  const accept = async () => {
    setBusy(true);
    try { const result = await api.acceptLegal(state.document.version); setState((current) => ({ ...current, status: result.status })); }
    catch (error) { notify?.(error.message); }
    finally { setBusy(false); }
  };

  return <div ref={sheetRef} role="dialog" aria-modal="true" aria-labelledby="legal-gate-title" className="fixed inset-0 z-[95] grid place-items-center bg-black/40 p-4">
    <div className="flex max-h-[90vh] w-full max-w-[640px] flex-col rounded-lg border border-line bg-surface">
      <h2 id="legal-gate-title" ref={heading} tabIndex={-1} className="border-b border-line px-5 py-4 text-lg font-extrabold outline-none">شرایط استفاده و حریم خصوصی</h2>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4"><LegalDocument document={state.document} /></div>
      <div className="border-t border-line px-5 py-4">
        <label className="flex cursor-pointer items-start gap-2 text-[13px] font-bold">
          <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} className="mt-1 h-4 w-4 accent-[rgb(var(--c-accent))]" />
          <span>شرایط استفاده و حریم خصوصی را خواندم و می‌پذیرم.</span>
        </label>
        <div className="mt-4 flex flex-wrap justify-between gap-3">
          <button onClick={onLogout} className="tap rounded-md border border-line px-4 text-[13px] font-bold">نمی‌پذیرم، خروج</button>
          <button disabled={!agreed || busy} onClick={accept} className="tap rounded-md bg-accent px-5 text-[13px] font-bold text-on-fill disabled:opacity-40">{busy ? 'در حال ثبت…' : 'می‌پذیرم'}</button>
        </div>
      </div>
    </div>
  </div>;
}

/** تنظیمات › حریم خصوصی: متن جاری برای کاربر؛ پیش‌نویس و موانع انتشار برای مدیر سامانه. */
export function LegalPanel() {
  const [state, setState] = useState(null);
  useEffect(() => {
    let cancelled = false;
    api.legal().then((result) => { if (!cancelled) setState(result); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);
  if (!state?.document) return null;
  const accepted = state.status.acceptedAt ? new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(state.status.acceptedAt)) : '';
  return <section aria-labelledby="legal-panel-title" className="mx-auto mt-8 w-full max-w-[760px] px-4">
    <h2 id="legal-panel-title" className="font-extrabold">شرایط استفاده
      {state.document.draft ? <span className="mr-2 rounded bg-paper px-2 py-0.5 text-xs font-bold text-muted">پیش‌نویس، فقط برای مدیر سامانه</span> : null}
    </h2>
    {accepted ? <p className="numbers mt-1 text-xs text-muted">پذیرفته‌شده در {accepted}</p> : null}
    {state.readiness?.length ? <div className="mt-3 rounded-md border border-line bg-paper px-3 py-2 text-[13px] leading-7">
      <p className="font-bold">پیش از انتشار لازم است:</p>
      <ul className="list-disc pr-5 text-muted">{state.readiness.map((item) => <li key={item}>{item}</li>)}</ul>
    </div> : null}
    <div className="mt-4"><LegalDocument document={state.document} /></div>
  </section>;
}
