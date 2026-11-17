import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { api } from '../../lib/api.js';
import { PersianDateInput } from '../../components/common.jsx';
import { formatAmount, persianDate, toPersianDigits, unitLabel } from '../../lib/format.js';
import { ListCount, ListEmpty, SearchPicker, ShowMore, contactOptions, useListView } from '../../components/LongList.jsx';
import { FacetSearch } from '../../components/FacetSearch.jsx';
import { useStickyState } from '../../lib/stickyState.js';
import { askConfirm } from '../../components/AppDialog.jsx';

const chequeKeys = (cheque) => [cheque.counterpartyName, cheque.serial, cheque.sayad, cheque.bankName, cheque.amount, cheque.statusLabel];

/**
 * دفتر چک.
 *
 * چک تا وصول نشود پول نیست، و تا برگشت نخورد طلب هم از بین نمی‌رود. سه حالتِ
 * جدا که هرکدام سند خودش را دارد؛ بدون این‌ها «اسناد دریافتنی» تا ابد بدهکار
 * می‌ماند و مانده‌اش با واقعیت هیچ نسبتی ندارد.
 *
 * نما (بازطراحی ۲۷ آبان ۱۴۰۵) همان الگوی فهرست کار است: وضعیت‌ها بالای جدول، یک سطر برای هر
 * چک، و کارها و فرمشان زیر همان سطر. منطق ثبت، وصول، برگشت و تعیین تکلیف دست نخورده است.
 */
const STATUS_TABS = [['open', 'در جریان'], ['deposited', 'نزد بانک'], ['cleared', 'وصول‌شده'], ['bounced', 'برگشتی'], ['transferred', 'واگذارشده']];
const STATUS_TONE = { open: ' tone-accent', deposited: ' tone-accent', cleared: ' tone-income', bounced: ' tone-warn', review: ' tone-warn' };
const ACTION_LABEL = { clear: 'وصول', deposit: 'نزد بانک', transfer: 'واگذاری', resolve: 'تعیین تکلیف', history: 'تاریخچه' };

/** کارهایی که روی یک چک در وضعیت فعلی‌اش می‌شود کرد؛ ترتیب همان ترتیب دکمه‌هاست. */
export function chequeActions(cheque) {
  const actions = [];
  if (['open', 'deposited'].includes(cheque?.status)) {
    actions.push('clear');
    if (cheque.status === 'open' && cheque.direction === 'receivable') actions.push('deposit', 'transfer');
    if (cheque.status === 'deposited') actions.push('withdraw');
    actions.push('bounce');
  }
  if (cheque?.status === 'review') actions.push('resolve');
  actions.push('history');
  return actions;
}
const EMPTY = {
  direction: 'receivable', counterpartyName: '', contactId: '', amount: '',
  dueAt: '', serial: '', bankName: '', against: 'income', note: '',
};

export default function ChequesPanel({ contacts = [], notify, refresh }) {
  const [state, setState] = useState({ items: [], summary: {} });
  const [query, setQuery] = useStickyState('cheques.query', '');
  const view = useListView(state.items, { query, keys: chequeKeys });
  const [status, setStatus] = useStickyState('cheques.status', 'open');
  const [draft, setDraft] = useState(EMPTY);
  const [busy, setBusy] = useState('');
  const [accounts, setAccounts] = useState([]);
  const [calendar, setCalendar] = useState(null);
  // یک چک در هر لحظه یک فرم باز دارد: وصول، سپردن، واگذاری، تعیین تکلیف یا تاریخچه.
  const [open, setOpen] = useState({ id: '', kind: '', history: [] });
  const [adding, setAdding] = useState(false);
  const [calendarOpen, setCalendarOpen] = useStickyState('cheques.calendar', false);

  const load = useCallback(async () => {
    try {
      const [cheques, calendarData] = await Promise.all([api.cheques({ status }), api.chequeCalendar(60)]);
      setState(cheques); setCalendar(calendarData);
    } catch (error) { notify(error.message); }
  }, [notify, status]);

  useEffect(() => { api.accounts().then(({ items }) => setAccounts((items || []).filter((account) => account.active !== 0))).catch(() => {}); }, []);

  useEffect(() => { load(); }, [load]);

  const submit = async (event) => {
    event.preventDefault();
    if (!draft.counterpartyName.trim() || !draft.amount) return;
    setBusy('save');
    try {
      const { item } = await api.recordCheque({ ...draft, amount: Number(draft.amount) });
      setDraft(EMPTY); setAdding(false);
      await load(); await refresh?.();
      notify(item.queuedForAccountant ? item.queuedReason : 'چک ثبت شد و سندش خورد.');
    } catch (error) { notify(error.message); }
    setBusy('');
  };

  const act = async (cheque, action, label) => {
    setBusy(cheque.id);
    try { await action(); setOpen({ id: '', kind: '', history: [] }); await load(); await refresh?.(); notify(label); }
    catch (error) { notify(error.message); }
    setBusy('');
  };

  const toggle = async (cheque, kind) => {
    if (open.id === cheque.id && open.kind === kind) { setOpen({ id: cheque.id, kind: '', history: [] }); return; }
    let history = [];
    if (kind === 'history') {
      try { ({ items: history } = await api.chequeHistory(cheque.id)); } catch (error) { notify(error.message); return; }
    }
    setOpen({ id: cheque.id, kind, history });
  };

  const summary = state.summary || {};
  const tabs = [...STATUS_TABS, ...(summary.review?.count ? [['review', 'نیازمند بررسی', summary.review.count]] : [])];
  const field = 'tap mt-1 w-full rounded-lg border border-line bg-surface px-3 text-[13px] text-ink';
  const rowToggle = (cheque) => setOpen(open.id === cheque.id ? { id: '', kind: '', history: [] } : { id: cheque.id, kind: '', history: [] });
  const bounce = async (cheque) => {
    if (await askConfirm(`چک ${cheque.counterpartyName} برگشت خورده؟ مبلغ به ${cheque.direction === 'payable' ? 'بدهی ما به' : 'طلب از'} همان شخص برمی‌گردد.`, { confirmLabel: 'ثبت برگشت چک', danger: true })) act(cheque, () => api.bounceCheque(cheque.id), 'چک برگشتی ثبت شد.');
  };
  const quiet = 'tap rounded-lg border border-line bg-surface px-3 text-[13px] font-semibold hover:text-ink disabled:opacity-45';

  return <section className="mt-5">
    <div className="stat-strip">
      <div><span className="block text-[12px] text-muted">چک دریافتی در جریان <span className="numbers">{toPersianDigits(summary.openReceivable?.count || 0)}</span></span><b className="numbers block">{formatAmount(summary.openReceivable?.total || 0)}</b></div>
      <div><span className="block text-[12px] text-muted">چک پرداختی در جریان <span className="numbers">{toPersianDigits(summary.openPayable?.count || 0)}</span></span><b className="numbers block">{formatAmount(summary.openPayable?.total || 0)}</b></div>
      <div><span className="block text-[12px] text-muted">برگشتی</span><b className={`numbers block${summary.bounced ? ' text-expense' : ''}`}>{formatAmount(summary.bounced || 0)}</b></div>
    </div>

    <DueCalendar calendar={calendar} open={calendarOpen} onToggle={setCalendarOpen} />

    <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
      <div role="group" aria-label="وضعیت چک" className="queue-stages">
        {tabs.map(([id, label, count]) => <button key={id} type="button" aria-pressed={status === id} onClick={() => { setStatus(id); setOpen({ id: '', kind: '', history: [] }); }}>
          {label}{count != null && <span className="numbers">{toPersianDigits(count)}</span>}
        </button>)}
      </div>
      <button type="button" aria-expanded={adding} aria-controls="cheque-new" onClick={() => setAdding(!adding)} className={quiet}>{adding ? 'بستن فرم' : 'ثبت چک'}</button>
    </div>

    {adding && <form id="cheque-new" onSubmit={submit} className="mt-3 rounded-lg border border-line bg-surface p-3">
      <h3 className="text-[13px] font-semibold">ثبت چک</h3>
      <div className="mt-2 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block text-[12px] text-muted">نوع
          <select value={draft.direction} onChange={(event) => setDraft({ ...draft, direction: event.target.value })} className={field}>
            <option value="receivable">چک دریافتی</option>
            <option value="payable">چک پرداختی</option>
          </select>
        </label>
        <div className="text-[12px] text-muted">شخص
          <SearchPicker className="mt-1" value={draft.contactId} onChange={(contactId, option) => setDraft({ ...draft, contactId, counterpartyName: option?.label || draft.counterpartyName })}
            options={contactOptions(contacts)} emptyLabel="انتخاب شخص" placeholder="جست‌وجوی نام شخص" ariaLabel="شخص" />
        </div>
        <label className="block text-[12px] text-muted">نام صاحب چک
          <input value={draft.counterpartyName} onChange={(event) => setDraft({ ...draft, counterpartyName: event.target.value })} className={field} />
        </label>
        <label className="block text-[12px] text-muted">مبلغ ({unitLabel()})
          <input inputMode="numeric" value={draft.amount} onChange={(event) => setDraft({ ...draft, amount: event.target.value.replace(/\D/g, '') })} className={`numbers ${field}`} />
        </label>
        <label className="block text-[12px] text-muted">شمارهٔ چک
          <input value={draft.serial} onChange={(event) => setDraft({ ...draft, serial: event.target.value })} className={`numbers ${field}`} />
        </label>
        <label className="block text-[12px] text-muted">بانک
          <input value={draft.bankName} onChange={(event) => setDraft({ ...draft, bankName: event.target.value })} className={field} />
        </label>
        <label className="text-[12px] text-muted">سررسید<PersianDateInput aria-label="سررسید چک" value={draft.dueAt} onChange={(iso) => setDraft({ ...draft, dueAt: iso })} /></label>
        <label className="block text-[12px] text-muted">بابت
          <select value={draft.against} onChange={(event) => setDraft({ ...draft, against: event.target.value })} className={field}>
            <option value="income">فروش یا خرید تازه</option>
            <option value="receivable">طلب یا بدهی قبلی</option>
          </select>
        </label>
      </div>
      {/* مهم‌ترین انتخاب همین است و بی‌سروصدا از دست می‌رود، پس نوشته می‌شود. */}
      <p className="mt-2 max-w-[760px] text-[12px] leading-6 text-muted">
        {draft.against === 'receivable'
          ? 'بابت طلب یا بدهی قبلی: درآمد یا هزینه‌ای دوباره شناسایی نمی‌شود؛ فقط حساب دریافتنی یا پرداختنی به اسناد دریافتنی یا پرداختنی می‌رود.'
          : 'بابت معاملهٔ تازه: همین حالا درآمد یا هزینه شناسایی می‌شود. اگر چک بابت طلب قبلی است و این گزینه بماند، همان فروش دو بار در سود دوره می‌آید.'}
      </p>
      <button disabled={busy === 'save' || !draft.counterpartyName.trim() || !draft.amount}
        className="tap mt-3 rounded-lg bg-accent px-4 text-[13px] font-semibold text-on-fill disabled:opacity-45 hover:bg-accent/90 active:brightness-90">
        {busy === 'save' ? 'در حال ثبت…' : 'ثبت چک'}
      </button>
    </form>}

    {state.items.length > 0 && <div className="mt-3"><FacetSearch query={query} onQuery={setQuery} groups={[]} onSelect={() => {}} placeholder="جست‌وجوی نام، شمارهٔ چک، صیادی یا بانک" label="جست‌وجوی چک‌ها" /></div>}
    {state.items.length > 0 && <ListCount view={view} noun="چک" />}
    {view.shown.length === 0 && <ListEmpty view={view} query={query} onClear={() => setQuery('')} empty="چکی در این وضعیت نیست." />}
    {view.shown.length > 0 && <div className="mt-2 overflow-hidden rounded-lg border border-line bg-surface">
      <table className="queue-table w-full table-fixed text-right text-[13px]">
        <caption className="sr-only">چک‌ها</caption>
        <thead><tr>
          <th className="w-[4.75rem] px-3">نوع</th>
          <th className="px-3">صاحب چک</th>
          <th className="hidden w-[8rem] px-3 md:table-cell">شماره</th>
          <th className="hidden w-[8rem] px-3 lg:table-cell">بانک</th>
          <th className="hidden w-[8.5rem] px-3 sm:table-cell">سررسید</th>
          <th className="hidden w-[8.5rem] px-3 md:table-cell">وضعیت</th>
          <th className="w-[8rem] px-3 text-left">مبلغ ({unitLabel()})</th>
        </tr></thead>
        <tbody>{view.shown.map((cheque) => {
          const isOpen = open.id === cheque.id;
          const detailId = `cheque-detail-${cheque.id}`;
          const actions = chequeActions(cheque);
          const overdue = ['open', 'deposited'].includes(cheque.status) && Boolean(cheque.dueAt) && Date.parse(cheque.dueAt) < Date.now();
          return [
            <tr key={cheque.id} className={`queue-row${isOpen ? ' is-open' : ''}`}
              onClick={(event) => { if (!event.target.closest('button, a, input, textarea, select, label')) rowToggle(cheque); }}>
              <td className="text-muted">{cheque.direction === 'receivable' ? 'دریافتی' : 'پرداختی'}</td>
              <td>
                <button type="button" aria-expanded={isOpen} aria-controls={detailId} onClick={() => rowToggle(cheque)} className="queue-open">
                  <ChevronLeft size={14} aria-hidden="true" className="queue-chevron" />
                  <span dir="auto" className="truncate">{cheque.counterpartyName}</span>
                </button>
              </td>
              <td className="numbers hidden truncate text-muted md:table-cell">{cheque.serial ? toPersianDigits(cheque.serial) : '—'}</td>
              <td className="hidden truncate text-muted lg:table-cell">{cheque.bankName || '—'}</td>
              <td className={`numbers hidden whitespace-nowrap sm:table-cell ${overdue ? 'text-expense' : 'text-muted'}`}>{cheque.dueAt ? <>{persianDate(cheque.dueAt)}{overdue && <span className="sr-only">، سررسید گذشته</span>}</> : '—'}</td>
              <td className="hidden whitespace-nowrap md:table-cell"><span className={`queue-stage${STATUS_TONE[cheque.status] || ' tone-idle'}`}>{cheque.statusLabel}</span></td>
              <td className="numbers whitespace-nowrap text-left">{formatAmount(cheque.amount)}</td>
            </tr>,
            isOpen && <tr key={`${cheque.id}-detail`} id={detailId} className="queue-detail"><td colSpan={7}>
              <div className="py-2 text-[13px] leading-6">
                <p className="text-muted">
                  {[cheque.statusLabel,
                    cheque.serial ? `شماره ${toPersianDigits(cheque.serial)}` : '',
                    cheque.bankName,
                    cheque.dueAt ? `سررسید ${persianDate(cheque.dueAt)}` : 'بی‌سررسید',
                    cheque.sayad ? `صیادی ${toPersianDigits(cheque.sayad)}` : '',
                    cheque.transferredTo ? `واگذار به ${cheque.transferredTo}` : '',
                    cheque.source === 'parsian' ? 'از پارسیان' : ''].filter(Boolean).join('، ')}
                </p>
                {cheque.reviewReason ? <p className="text-warn">{cheque.reviewReason}</p> : null}
                <div role="group" aria-label="کارهای این چک" className="queue-stages mt-2">
                  {actions.map((action) => {
                    if (action === 'withdraw') return <button key={action} type="button" disabled={busy === cheque.id} onClick={() => act(cheque, () => api.chequeAction(cheque.id, 'withdraw'), 'چک از بانک پس گرفته شد.')}>پس‌گرفتن از بانک</button>;
                    if (action === 'bounce') return <button key={action} type="button" disabled={busy === cheque.id} onClick={() => bounce(cheque)}>برگشت</button>;
                    const label = action === 'clear' && cheque.direction === 'payable' ? 'پاس' : ACTION_LABEL[action];
                    return <button key={action} type="button" disabled={busy === cheque.id} aria-pressed={open.kind === action} onClick={() => toggle(cheque, action)}>{label}</button>;
                  })}
                </div>
                {open.kind && <ChequeForm key={`${cheque.id}:${open.kind}`} kind={open.kind} cheque={cheque} accounts={accounts} contacts={contacts} history={open.history}
                  busy={busy === cheque.id} onSubmit={(action, payload, label) => act(cheque, () => api.chequeAction(cheque.id, action, payload), label)} />}
              </div>
            </td></tr>,
          ];
        })}</tbody>
      </table>
    </div>}
    <ShowMore view={view} />
  </section>;
}

/** سررسیدهای پیش رو: سررسیدگذشته همیشه دیده می‌شود؛ جدول روزها با یک کلیک باز می‌شود تا فهرست چک‌ها پایین نرود. */
function DueCalendar({ calendar, open, onToggle }) {
  if (!calendar || (!calendar.overdue.items.length && !calendar.days.length)) return null;
  const { overdue, days } = calendar;
  return <div className="mt-3">
    {overdue.items.length > 0 && <p className="text-[13px] leading-6 text-expense">
      {toPersianDigits(overdue.items.length)} چک سررسیدگذشته هنوز باز است:
      {overdue.receivable ? <> دریافتنی <span className="numbers">{formatAmount(overdue.receivable)}</span></> : null}
      {overdue.receivable && overdue.payable ? '،' : ''}
      {overdue.payable ? <> پرداختنی <span className="numbers">{formatAmount(overdue.payable)}</span></> : null}
    </p>}
    <button type="button" aria-expanded={Boolean(open)} aria-controls="cheque-calendar" onClick={() => onToggle(!open)} className="queue-open mt-1 !w-auto text-[13px] font-semibold">
      <ChevronLeft size={14} aria-hidden="true" className={`shrink-0 text-muted${open ? ' -rotate-90' : ''}`} />
      تقویم سررسید ۶۰ روز آینده
      <span className="numbers font-normal text-muted">{toPersianDigits(days.length)} روز</span>
    </button>
    {open && <div id="cheque-calendar" className="mt-2 overflow-x-auto rounded-lg border border-line bg-surface">
      {days.length === 0 ? <p className="px-4 py-4 text-[13px] text-muted">در ۶۰ روز آینده سررسیدی نیست.</p> : <table className="product-table w-full text-right text-[13px]">
        <caption className="sr-only">جمع چک‌های سررسید هر روز</caption>
        <thead><tr>
          <th className="w-[8.5rem] px-3">روز</th>
          <th className="w-[8.5rem] px-3 text-left">دریافتنی</th>
          <th className="w-[8.5rem] px-3 text-left">پرداختنی</th>
          <th className="w-[8.5rem] px-3 text-left">خالص</th>
          <th className="hidden px-3 md:table-cell">صاحبان چک</th>
        </tr></thead>
        <tbody>{days.slice(0, 20).map((day) => <tr key={day.day}>
          <td className="numbers whitespace-nowrap px-3">{persianDate(day.dueAt)}</td>
          <td className="numbers px-3 text-left">{day.receivable ? formatAmount(day.receivable) : ''}</td>
          <td className="numbers px-3 text-left">{day.payable ? formatAmount(day.payable) : ''}</td>
          <td className={`numbers px-3 text-left${day.net < 0 ? ' text-expense' : ''}`}>{day.net < 0 ? '−' : ''}{formatAmount(Math.abs(day.net))}</td>
          <td className="hidden max-w-0 truncate px-3 text-muted md:table-cell">{day.items.map((item) => item.counterpartyName).join('، ')}</td>
        </tr>)}</tbody>
      </table>}
      {days.length > 20 && <p className="border-t border-line px-3 py-2 text-[12px] text-muted">{toPersianDigits(20)} روز اول از {toPersianDigits(days.length)} روز نشان داده شده است.</p>}
    </div>}
    {calendar.undated > 0 && <p className="mt-1 text-[12px] text-muted">{toPersianDigits(calendar.undated)} چک باز سررسید ندارد.</p>}
  </div>;
}

const RESOLVE_OPTIONS = [['open', 'هنوز در جریان است'], ['cleared', 'وصول یا پاس شده'], ['bounced', 'برگشت خورده'], ['transferred', 'واگذار شده'], ['cancelled', 'ابطال شده']];

/** فرم کوچک زیر هر چک. هر کار همان چیزی را می‌پرسد که بی‌آن حدس لازم می‌شد. */
function ChequeForm({ kind, cheque, accounts, contacts, history, busy, onSubmit }) {
  const banks = accounts.filter((account) => account.kind === 'bank');
  const moneyAccounts = [...banks, ...accounts.filter((account) => account.kind !== 'bank')];
  const [values, setValues] = useState({
    accountId: cheque.defaultAccountId || cheque.bankAccountId || banks[0]?.id || moneyAccounts[0]?.id || '', occurredAt: '',
    contactId: '', counterpartyName: '', status: 'open', documentNumber: '', fiscalYear: '', transferredTo: '', note: '',
  });
  const set = (patch) => setValues((current) => ({ ...current, ...patch }));
  const field = 'tap mt-1 w-full rounded-lg border border-line bg-surface px-3 text-[13px] text-ink';
  const label = 'block text-[12px] text-muted';

  if (kind === 'history') {
    return <ol className="mt-3 space-y-1 text-[13px] leading-6">
      {history.length === 0 && <li className="text-muted">تاریخچه‌ای ثبت نشده است.</li>}
      {history.map((row, index) => <li key={index}>
        <span className="numbers text-muted">{persianDate(row.at)}</span> {row.statusLabel}{row.note ? `، ${row.note}` : ''}
        {row.documentNumber ? <span className="text-muted"> (سند {toPersianDigits(row.documentNumber)})</span> : null}
      </li>)}
    </ol>;
  }

  const submit = (event) => {
    event.preventDefault();
    const at = values.occurredAt || undefined;
    if (kind === 'clear') onSubmit('clear', { accountId: values.accountId, occurredAt: at }, cheque.direction === 'payable' ? 'چک پاس شد.' : 'چک وصول شد.');
    if (kind === 'deposit') onSubmit('deposit', { accountId: values.accountId, occurredAt: at }, 'چک نزد بانک ثبت شد؛ سندی نخورد.');
    if (kind === 'transfer') onSubmit('transfer', { contactId: values.contactId, counterpartyName: values.counterpartyName, occurredAt: at }, 'چک واگذار شد و از بدهی گیرنده کم شد.');
    if (kind === 'resolve') onSubmit('resolve', { status: values.status, documentNumber: values.documentNumber, fiscalYear: values.fiscalYear, transferredTo: values.transferredTo, note: values.note }, 'تکلیف چک روشن شد.');
  };

  return <form onSubmit={submit} className="mt-3 grid items-end gap-3 border-t border-line pt-3 sm:grid-cols-3">
    {(kind === 'clear' || kind === 'deposit') && <label className={label}>حساب
      <select value={values.accountId} onChange={(event) => set({ accountId: event.target.value })} className={field}>
        {(kind === 'deposit' ? banks : moneyAccounts).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
      </select>
    </label>}
    {kind === 'deposit' && banks.length === 0 && <p className="text-[12px] text-warn sm:col-span-3">حساب بانکی تعریف نشده است؛ اول در «بانک‌ها و صندوق» بانک تعریف شود.</p>}
    {kind === 'transfer' && <>
      <div className="text-[12px] text-muted">گیرنده
        <SearchPicker className="mt-1" value={values.contactId} onChange={(contactId, option) => {
          set({ contactId, counterpartyName: option?.label || values.counterpartyName });
        }} options={contactOptions(contacts)} emptyLabel="انتخاب گیرنده" placeholder="جست‌وجوی نام گیرنده" ariaLabel="گیرنده" />
      </div>
      <label className={label}>یا نام گیرنده
        <input value={values.counterpartyName} onChange={(event) => set({ counterpartyName: event.target.value, contactId: '' })} className={field} />
      </label>
    </>}
    {kind === 'resolve' && <>
      <label className={label}>وضعیت واقعی
        <select value={values.status} onChange={(event) => set({ status: event.target.value })} className={field}>
          {RESOLVE_OPTIONS.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
        </select>
      </label>
      {values.status !== 'open' && <>
        <label className={label}>شمارهٔ سند همین رویداد
          <input inputMode="numeric" value={values.documentNumber} onChange={(event) => set({ documentNumber: event.target.value.replace(/\D/g, '') })} className={`${field} numbers`} />
        </label>
        <label className={label}>سال مالی (اگر شماره تکراری است)
          <input inputMode="numeric" value={values.fiscalYear} onChange={(event) => set({ fiscalYear: event.target.value.replace(/\D/g, '') })} className={`${field} numbers`} />
        </label>
      </>}
      {values.status === 'transferred' && <label className={label}>واگذار به
        <input value={values.transferredTo} onChange={(event) => set({ transferredTo: event.target.value })} className={field} />
      </label>}
      <p className="text-[12px] leading-5 text-muted sm:col-span-3">
        {values.status === 'open' ? 'چک باز می‌شود و وصول یا برگشتش از همین‌جا سند می‌خورد.' : 'سند تازه‌ای ساخته نمی‌شود؛ فقط چک به سندی وصل می‌شود که همین رویداد را در دفتر دارد.'}
      </p>
    </>}
    {kind !== 'resolve' && <label className="text-[12px] text-muted">تاریخ<PersianDateInput direction="past" aria-label="تاریخ" value={values.occurredAt} onChange={(iso) => set({ occurredAt: iso })} /></label>}
    <button disabled={busy || ((kind === 'clear' || kind === 'deposit') && !values.accountId) || (kind === 'transfer' && !values.counterpartyName.trim())}
      className="tap justify-self-start rounded-lg bg-accent px-4 text-[13px] font-semibold text-on-fill disabled:opacity-45 hover:bg-accent/90 active:brightness-90">
      {{ clear: cheque.direction === 'payable' ? 'ثبت پاس' : 'ثبت وصول', deposit: 'ثبت نزد بانک', transfer: 'ثبت واگذاری', resolve: 'ثبت تکلیف' }[kind]}
    </button>
  </form>;
}
