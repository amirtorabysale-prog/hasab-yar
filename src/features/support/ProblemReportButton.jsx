import { lazy, Suspense, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { MessageSquareWarning } from 'lucide-react';
import { api } from '../../lib/api.js';
import { toPersianDigits } from '../../lib/format.js';

// دکمهٔ «گزارش مشکل» در نوار بالای همهٔ صفحه‌ها. برگه فقط با اولین باز شدن بار می‌شود.
const ProblemReportSheet = lazy(() => import('./ProblemReportSheet.jsx'));

export function ProblemReportButton({ where, screen, section, experience, isSystemAdmin, notify, onOpenInbox }) {
  const [open, setOpen] = useState(false);
  const [unseen, setUnseen] = useState(0);

  // مدیر سامانه کنار دکمه شمار گزارش‌های تازه را می‌بیند؛ بقیه هیچ درخواستی نمی‌فرستند.
  useEffect(() => {
    if (!isSystemAdmin) return undefined;
    let cancelled = false;
    api.problemReportUnseenCount().then((result) => { if (!cancelled) setUnseen(Number(result.count) || 0); }).catch(() => {});
    return () => { cancelled = true; };
  }, [isSystemAdmin, screen, section]);

  return <>
    <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog"
      className="tap flex items-center gap-1.5 rounded-lg border border-line px-2.5 text-[13px] font-bold hover:bg-paper hover:text-ink">
      <MessageSquareWarning size={18} aria-hidden="true" />
      <span className="hidden sm:inline">گزارش مشکل</span>
      <span className="sr-only sm:hidden">گزارش مشکل</span>
    </button>
    {isSystemAdmin && unseen > 0 ? <button type="button" onClick={onOpenInbox}
      className="numbers grid h-7 min-w-7 place-items-center rounded-full bg-expense px-2 text-xs font-extrabold text-on-fill hover:bg-expense/90"
      aria-label={`${toPersianDigits(unseen)} گزارش مشکل تازه؛ باز کردن صندوق گزارش‌ها`}>{toPersianDigits(unseen)}</button> : null}
    {/* نوار بالا backdrop-filter دارد و ظرفِ هر عنصر fixed درونش می‌شود؛ برگه بیرون از آن، در body. */}
    {open ? createPortal(<div dir="rtl" className="text-ink"><Suspense fallback={null}>
      <ProblemReportSheet close={() => setOpen(false)} where={where} screen={screen} section={section} experience={experience} notify={notify} />
    </Suspense></div>, document.body) : null}
  </>;
}
