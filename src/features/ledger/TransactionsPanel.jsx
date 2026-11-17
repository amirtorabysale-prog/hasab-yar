// برگهٔ «تراکنش‌ها»ی دفتر مالی: جست‌وجو، اصلاح و حذف ثبت‌ها.
//
// از src/features/ledger/LedgerPage.jsx جدا شد. در بازطراحی (۲۷ آبان ۱۴۰۵) کارت‌های بلند جدول
// شدند: تاریخ، شرح، دسته، حساب، شخص و مبلغ؛ فیلتر نوع داخل جعبهٔ جست‌وجو رفت و مبلغ خنثی شد.

import { Pencil, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { useSheetA11y } from '../../components/sheetA11y.js';
import { formatSignedAmount, persianDate, toPersianDigits, unitLabel } from '../../lib/format.js';
import { LIST_STEP, SearchPicker, ShowMore, contactOptions } from '../../components/LongList.jsx';
import { FacetSearch } from '../../components/FacetSearch.jsx';
import { useStickyState } from '../../lib/stickyState.js';
import { askConfirm } from '../../components/AppDialog.jsx';

const TYPE_OPTIONS = [['', 'همه'], ['income', 'درآمد'], ['expense', 'هزینه']];

/** وضعیتی که جلوی اصلاح و حذف را می‌گیرد؛ متن کوتاه در سطر و توضیحش در راهنمای همان متن. */
export function transactionLock(item) {
  if (item?.journalDeferred) return { label: 'در انتظار بررسی', hint: 'در ماندهٔ قطعی حساب نشده است.', tone: ' tone-warn' };
  if (item?.status === 'allocated') return { label: 'متصل به تسویه', hint: 'اصلاح از بخش فاکتور انجام می‌شود.', tone: ' tone-idle' };
  return null;
}

export function TransactionsPanel({ categories, accounts = [], contacts, notify, refresh }) {
  const [query, setQuery] = useStickyState('transactions.query', '');
  const [type, setType] = useStickyState('transactions.type', '');
  const [result, setResult] = useState({ items: [], total: 0 });
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState(null);
  const editSheetRef = useSheetA11y(editing ? () => setEditing(null) : null);
  // بیش از ۵۰ ثبت: «نمایش بیشتر» سقف را بالا می‌برد؛ جست‌وجوی تازه از ۵۰ شروع می‌شود.
  const [limit, setLimit] = useState(LIST_STEP);
  useEffect(() => { setLimit(LIST_STEP); }, [query, type]);
  const load = useCallback(() => api.transactions({ query, type, limit }).then((data) => { setResult(data); setLoaded(true); }).catch((error) => notify(error.message)), [query, type, limit, notify]);
  useEffect(() => { const timer = window.setTimeout(load, 180); return () => window.clearTimeout(timer); }, [load]);
  const remove = async (id) => {
    if (!await askConfirm('این تراکنش از دفتر حذف شود؟ سابقهٔ تغییر برای امنیت باقی می‌ماند.', { confirmLabel: 'حذف تراکنش', danger: true })) return;
    try { await api.deleteTransaction(id); } catch (error) { notify(error.message); return; }
    notify('تراکنش حذف شد.'); load(); refresh();
  };
  const save = async (event) => {
    event.preventDefault();
    try { await api.updateTransaction(editing.id, editing); } catch (error) { notify(error.message); return; }
    setEditing(null); notify('اصلاح تراکنش ذخیره شد.'); load(); refresh();
  };
  const filtered = Boolean(query.trim() || type);
  const field = 'tap mt-1 w-full rounded-lg border border-line bg-surface px-3 text-[13px] text-ink';

  return <section className="mt-5">
    <FacetSearch query={query} onQuery={setQuery} placeholder="جست‌وجوی دسته، شخص یا شرح" label="جست‌وجوی تراکنش‌ها"
      groups={[{ id: 'type', label: 'نوع', value: type, options: TYPE_OPTIONS }]} onSelect={(_group, value) => setType(value)} />
    <p className="mt-2 text-[12px] text-muted" aria-live="polite"><span className="numbers">{toPersianDigits(result.total)}</span> تراکنش</p>

    {result.items.length > 0 && <div className="mt-2 overflow-x-auto rounded-lg border border-line bg-surface">
      <table className="product-table w-full text-right text-[13px]">
        <caption className="sr-only">تراکنش‌ها</caption>
        <thead><tr>
          <th className="w-[7.5rem] px-3">تاریخ</th>
          <th className="px-3">شرح</th>
          <th className="hidden w-[9rem] px-3 md:table-cell">دسته</th>
          <th className="hidden w-[9rem] px-3 lg:table-cell">حساب</th>
          <th className="hidden w-[10rem] px-3 lg:table-cell">شخص</th>
          <th className="w-[8.5rem] px-3 text-left">مبلغ ({unitLabel()})</th>
          <th className="w-[4.75rem] px-2"><span className="sr-only">اصلاح و حذف</span></th>
        </tr></thead>
        <tbody>{result.items.map((item) => {
          const lock = transactionLock(item);
          const text = item.rawText || item.note || item.category;
          return <tr key={item.id}>
            <td className="numbers whitespace-nowrap px-3 text-muted">{item.occurredAt ? persianDate(item.occurredAt) : '—'}</td>
            <td className="max-w-0 px-3">
              <span className="flex min-w-0 items-center gap-2">
                {lock && <span className={`queue-stage shrink-0${lock.tone}`} title={lock.hint}>{lock.label}<span className="sr-only">: {lock.hint}</span></span>}
                <span dir="auto" className="truncate" title={text}>{toPersianDigits(text)}</span>
              </span>
              <span className="mt-0.5 block truncate text-[12px] text-muted md:hidden">{[item.category, item.accountName, item.contactName].filter(Boolean).join('، ')}</span>
            </td>
            <td className="hidden truncate px-3 md:table-cell">{item.category}</td>
            <td className="hidden truncate px-3 text-muted lg:table-cell">{item.accountName || '—'}</td>
            <td className="hidden truncate px-3 text-muted lg:table-cell">{item.contactName || '—'}</td>
            <td className="numbers whitespace-nowrap px-3 text-left">{formatSignedAmount(item)}</td>
            <td className="whitespace-nowrap px-2 text-left">
              {!lock && <>
                <button type="button" onClick={() => setEditing(item)} className="row-icon" aria-label="اصلاح تراکنش" title="اصلاح"><Pencil size={15} aria-hidden="true" /></button>
                <button type="button" onClick={() => remove(item.id)} className="row-icon" aria-label="حذف تراکنش" title="حذف"><Trash2 size={15} aria-hidden="true" /></button>
              </>}
            </td>
          </tr>;
        })}</tbody>
      </table>
    </div>}

    {loaded && result.items.length === 0 && <div className="mt-2 rounded-lg border border-line bg-surface px-4 py-6 text-sm text-muted">
      <p>{filtered ? 'با این جست‌وجو تراکنشی پیدا نشد.' : 'هنوز تراکنشی ثبت نشده است.'}</p>
      {filtered && <button type="button" onClick={() => { setQuery(''); setType(''); }} className="tap mt-2 rounded-lg border border-line bg-surface px-3 text-[13px] font-semibold text-ink hover:text-ink">نمایش همهٔ تراکنش‌ها</button>}
    </div>}

    <ShowMore view={{ hasMore: result.items.length < result.total, matched: result.total, shown: result.items, more: () => setLimit((value) => value + LIST_STEP) }} />

    {editing && <div ref={editSheetRef} className="fixed inset-0 z-[75] grid place-items-center bg-scrim/40 p-4">
      <form onSubmit={save} role="dialog" aria-modal="true" aria-labelledby="transaction-edit-title" className="w-full max-w-[480px] rounded-lg border border-line bg-paper p-4">
        <div className="flex items-center justify-between">
          <h2 id="transaction-edit-title" className="text-[15px] font-semibold">اصلاح تراکنش</h2>
          <button aria-label="بستن" type="button" onClick={() => setEditing(null)} className="row-icon"><X size={17} aria-hidden="true" /></button>
        </div>
        <label className="mt-4 block text-[12px] text-muted">مبلغ ({unitLabel()})
          <input inputMode="numeric" value={editing.amount} onChange={(event) => setEditing({ ...editing, amount: event.target.value.replace(/\D/g, '') })} className={`numbers ${field}`} />
        </label>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="block text-[12px] text-muted">نوع
            <select value={editing.type} onChange={(event) => setEditing({ ...editing, type: event.target.value })} className={field}><option value="income">درآمد</option><option value="expense">هزینه</option></select>
          </label>
          <label className="block min-w-0 text-[12px] text-muted">دسته
            <select value={editing.category} onChange={(event) => setEditing({ ...editing, category: event.target.value })} className={field}>{categories.filter((item) => item.type === editing.type).map((item) => <option key={item.id}>{item.name}</option>)}</select>
          </label>
        </div>
        <label className="mt-3 block text-[12px] text-muted">حساب
          <select value={editing.accountId || 'cash'} onChange={(event) => setEditing({ ...editing, accountId: event.target.value })} className={field}>{accounts.filter((account) => account.active).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select>
        </label>
        <div className="mt-3 text-[12px] text-muted">شخص
          <SearchPicker className="mt-1" value={editing.contactId || ''} onChange={(contactId) => setEditing({ ...editing, contactId })} options={contactOptions(contacts)} emptyLabel="بدون شخص" placeholder="جست‌وجوی نام شخص" ariaLabel="شخص" />
        </div>
        <label className="mt-3 block text-[12px] text-muted">یادداشت
          <textarea value={editing.note || ''} onChange={(event) => setEditing({ ...editing, note: event.target.value })} className="mt-1 min-h-20 w-full rounded-lg border border-line bg-surface p-3 text-[13px] text-ink" />
        </label>
        <div className="mt-4 flex gap-2">
          <button className="tap rounded-lg bg-accent px-4 text-[13px] font-semibold text-on-fill hover:bg-accent/90 active:brightness-90">ذخیرهٔ اصلاح</button>
          <button type="button" onClick={() => setEditing(null)} className="tap rounded-lg border border-line bg-surface px-3 text-[13px] font-semibold hover:text-ink">انصراف</button>
        </div>
      </form>
    </div>}
  </section>;
}
