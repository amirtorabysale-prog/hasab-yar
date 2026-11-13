import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { toPersianDigits } from '../lib/format.js';

const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];

/** «۱۴۰۵-۰۸» → «آبان ۱۴۰۵». */
export function periodLabel(period) {
  const [year, month] = String(period || '').split('-').map(Number);
  if (!year || !month || month < 1 || month > 12) return '';
  return `${MONTHS[month - 1]} ${toPersianDigits(year)}`;
}

/**
 * دورهٔ جاری کنار نام دفتر فعال در سرآیند ثابت (الگوی مشترک برنامه‌های خوب، research/global.md بند ۶).
 * فقط نمایش است: حساب‌یار هنوز فیلتر سراسری دوره ندارد، پس «قبلی و بعدی» این‌جا معنایی ندارد.
 * دفتر شخصی دورهٔ حسابداری ندارد و چیزی نشان داده نمی‌شود؛ خطای خواندن هم سرآیند را خالی نمی‌کند.
 */
export function PeriodContext({ workspaceId, business }) {
  const [state, setState] = useState(null);
  useEffect(() => {
    if (!business) { setState(null); return undefined; }
    let alive = true;
    api.accountingPeriods()
      .then((result) => {
        if (!alive) return;
        const current = result.currentPeriod;
        const locked = (result.items || []).some((item) => item.period === current && item.status === 'locked');
        setState(current ? { period: current, locked } : null);
      })
      .catch(() => { if (alive) setState(null); });
    return () => { alive = false; };
  }, [workspaceId, business]);
  const label = periodLabel(state?.period);
  if (!label) return null;
  return <span className="period-context" title={state.locked ? 'دورهٔ جاری بسته است' : 'دورهٔ جاری باز است'}>
    {label}{state.locked && <span className="text-expense"> · بسته</span>}
  </span>;
}
