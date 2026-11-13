// بایگانی فاکتورهای بکاپ پارسیان، زیر برگهٔ «فاکتور».
//
// فقط‌خواندنی است و در «مطالبات باز» شمرده نمی‌شود: پارسیان نمی‌گوید کدام دریافت
// کدام فاکتور را بست، و طلب واقعی همان ماندهٔ طرف حساب در دفتر کل است. هر فاکتور
// شمارهٔ سند پارسیانِ خودش را دارد که در دفتر اسناد هم هست.

import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { formatAmount, toPersianDigits, unitLabel } from '../../lib/format.js';
import { FilterChips, ListCount, ListEmpty, SearchField, ShowMore, useListView } from '../../components/LongList.jsx';
import { useStickyState } from '../../lib/stickyState.js';

const FILTERS = [['', 'همه'], ['sales', 'فروش'], ['purchase', 'خرید']];
// شماره، طرف حساب، تاریخ و نام کالاهای هر فاکتور جست‌وجو می‌شوند.
const archiveKeys = (item) => [item.number, item.counterpartyName, item.jalaliDate, item.sanad, ...(item.lines || []).map((line) => line.title)];
const MOADIAN_LABELS = { success: 'ارسال شد', failed: 'خطای سامانه', pending: 'بی‌نتیجه' };
const MOADIAN_TONES = { success: 'border-income/40 text-income', failed: 'border-expense/40 text-expense', pending: 'border-line text-muted' };

/** سابقهٔ سامانهٔ مؤدیان در بکاپ: چند صورت‌حساب رفت، کدام‌ها خطا گرفتند و چرا. */
function MoadianSummary({ moadian }) {
  if (!moadian?.total) return null;
  const open = moadian.open || [];
  return <div className="mt-3 rounded-lg border border-line bg-paper p-3 text-[13px]">
    <p className="font-bold">سامانهٔ مؤدیان</p>
    <p className="mt-1 text-xs leading-6 text-muted">
      {toPersianDigits(moadian.success)} صورت‌حساب پذیرفته شد · {toPersianDigits(moadian.failed)} خطا · {toPersianDigits(moadian.pending)} بی‌نتیجه
      {moadian.notSent > 0 ? <> · <b className="text-expense">{toPersianDigits(moadian.notSent)} فاکتور فروش هیچ ارسالی ندارد</b></> : null}
      {' '}(از سابقهٔ همین بکاپ؛ وضعیت امروزِ سامانه را خود سامانه می‌گوید).
    </p>
    {open.length > 0 && <ul className="mt-2 space-y-1.5">{open.map((record) => <li key={record.source} className="text-xs leading-6">
      <b className={record.status === 'failed' ? 'text-expense' : 'text-muted'}>{MOADIAN_LABELS[record.status]}</b>
      {' · '}{record.invoiceNumber ? `فاکتور فروش ${toPersianDigits(record.invoiceNumber)}` : 'بی‌شمارهٔ فاکتور'} ({record.subjectLabel})
      {record.sentDate ? ` · ${toPersianDigits(record.sentDate)}` : ''}
      {record.messages?.length > 0 && <span className="block text-muted">{record.messages.join(' — ')}</span>}
    </li>)}</ul>}
  </div>;
}

export function ParsianInvoiceArchive({ notify }) {
  const [data, setData] = useState(null);
  const [kind, setKind] = useStickyState('parsianArchive.kind', '');
  const [query, setQuery] = useStickyState('parsianArchive.query', '');
  const view = useListView(data?.items, { query, keys: archiveKeys });
  useEffect(() => {
    let alive = true;
    api.parsianInvoiceArchive(kind).then((response) => { if (alive) setData(response); }).catch((error) => { if (alive) notify?.(error.message); });
    return () => { alive = false; };
    // notify هر رندر والد تازه است؛ فقط تغییر نوع، دوباره می‌خواند.

  }, [kind]);
  // دفتری که بکاپ پارسیان ندارد این بخش را نمی‌بیند.
  if (!data || (!data.items.length && !kind)) return null;
  const total = (name) => data.totals.find((item) => item.kind === name) || { count: 0, gross: 0 };
  return <section aria-labelledby="parsian-archive-title" className="rounded-xl border border-line bg-surface p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 id="parsian-archive-title" className="font-extrabold">فاکتورهای بکاپ پارسیان</h2>
        <p className="mt-1 text-xs leading-5 text-muted">بایگانی فقط‌خواندنی؛ مبلغ هر کدام با سند پارسیانِ خودش در دفتر کل نشسته و طلب و بدهی از ماندهٔ طرف حساب خوانده می‌شود، نه از این فهرست.</p>
      </div>
      <FilterChips label="نوع فاکتور" value={kind} onChange={setKind} options={FILTERS} />
    </div>
    <div className="mt-3 grid grid-cols-2 gap-2">
      {[['sales', 'فروش'], ['purchase', 'خرید']].map(([name, label]) => <div key={name} className="rounded-lg border border-line bg-paper p-3">
        <p className="text-xs text-muted">{label} — {toPersianDigits(total(name).count)} فاکتور</p>
        <b className="numbers mt-1 block">{formatAmount(total(name).gross)} {unitLabel()}</b>
        <p className="text-[11px] text-muted">با مالیات، از ردیف طرف حساب در سند</p>
      </div>)}
    </div>
    <MoadianSummary moadian={data.moadian} />
    <SearchField className="mt-3" value={query} onChange={setQuery} placeholder="شماره، طرف حساب، تاریخ یا نام کالا" />
    <ListCount view={view} noun="فاکتور" />
    {view.shown.length === 0 && <ListEmpty view={view} query={query} onClear={() => setQuery('')} empty="فاکتوری از این نوع نیست." />}
    {view.shown.length > 0 && <ul className="mt-2 divide-y divide-line rounded-lg border border-line bg-paper">
      {view.shown.map((item) => <li key={item.id}>
        <details className="group px-3 py-2">
          <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 text-[13px]">
            <span className="min-w-0">
              <b>{item.kindLabel} {toPersianDigits(item.number)}</b>
              <span className="mr-2 text-muted">{item.counterpartyName || 'بی‌طرف حساب'}</span>
            </span>
            <span className="flex items-center gap-3 text-xs text-muted">
              <span className="numbers">{toPersianDigits(item.jalaliDate)}</span>
              {item.sanad > 0 && <span>سند {toPersianDigits(item.sanad)}</span>}
              {item.kind === 'sales' && !item.moadian && data.moadian?.total > 0 && <span className="rounded-full border border-expense/40 px-2 py-0.5 text-[11px] font-bold text-expense">مؤدیان: ارسال نشده</span>}
              {item.moadian && <span title={item.moadian.messages?.join(' — ') || ''} className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${MOADIAN_TONES[item.moadian.status]}`}>مؤدیان: {MOADIAN_LABELS[item.moadian.status]}</span>}
              <b className="numbers text-[13px] text-ink">{item.gross != null ? formatAmount(item.gross) : item.subtotal != null ? formatAmount(item.subtotal) : '—'}</b>
            </span>
          </summary>
          <div className="mt-2 overflow-x-auto overflow-y-hidden">
            <table className="w-full min-w-[420px] text-right text-xs">
              <thead className="text-muted"><tr><th className="p-1 font-bold">کالا</th><th className="p-1 font-bold">تعداد</th><th className="p-1 font-bold">قیمت واحد</th><th className="p-1 font-bold">جمع</th></tr></thead>
              <tbody>{item.lines.map((line, index) => <tr key={index} className="border-t border-line">
                <td className="p-1">{line.title}</td>
                <td className="numbers p-1">{toPersianDigits(line.quantity)} {line.unit}</td>
                <td className="numbers p-1">{line.unitPrice != null ? formatAmount(line.unitPrice) : '—'}</td>
                <td className="numbers p-1">{line.total != null ? formatAmount(line.total) : '—'}</td>
              </tr>)}</tbody>
            </table>
          </div>
          <p className="mt-1 text-[11px] text-muted">
              جمع ردیف‌ها {item.subtotal != null ? `${formatAmount(item.subtotal)} ${unitLabel()}` : 'نامشخص'}
              {item.gross != null && item.subtotal != null && item.gross !== item.subtotal ? ` — با مالیات و عوارض ${formatAmount(item.gross)} ${unitLabel()}` : ''}
              {!item.amountsExact ? ' — بخشی از مبلغ‌ها در واحد این دفتر دقیق درنمی‌آمد؛ سند پارسیان مرجع است.' : ''}
          </p>
          {item.moadian?.messages?.length > 0 && <p className="mt-1 text-[11px] leading-5 text-expense">پیام سامانهٔ مؤدیان: {item.moadian.messages.join(' — ')}</p>}
        </details>
      </li>)}
    </ul>}
    <ShowMore view={view} />
  </section>;
}
