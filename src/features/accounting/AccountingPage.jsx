import JournalExplorer from './JournalExplorer.jsx';
import PayrollPanel from './PayrollPanel.jsx';
import PersonnelPanel from './PersonnelPanel.jsx';
import YearClosePanel from './YearClosePanel.jsx';
import { RotateCcw, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api.js';
import { digitsOnly } from '../../components/common.jsx';
import { formatAmount, persianDate, toPersianDigits, unitLabel } from '../../lib/format.js';
import { SearchPicker, ledgerAccountOptions } from '../../components/LongList.jsx';
import { askConfirm, askText } from '../../components/AppDialog.jsx';

function currentPersianPeriod(date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA-u-ca-persian', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit' }).formatToParts(date).filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}`;
}

// تراز آزمایشی فقط در «گزارش‌های حسابداری» است (دو تا هشت ستونی، اکسل، چاپ)؛ نسخهٔ سادهٔ این‌جا تکرارش بود.
// کارتابل اسناد زبانهٔ «صف حسابدار» است (WorklistPage.jsx)؛ نشانی‌اش همان #/accounting/worklist.
const ACCOUNTING_SECTIONS = ['journals', 'entry', 'payroll', 'period'];

export function AccountingPage({ access, notify, initialSection = '', onSectionChange }) {
  const [section, setSection] = useState(ACCOUNTING_SECTIONS.includes(initialSection) ? initialSection : 'journals');
  // انتخاب از منو در حالی که همین صفحه باز است، زبانه را عوض می‌کند.
  useEffect(() => { if (ACCOUNTING_SECTIONS.includes(initialSection)) setSection(initialSection); }, [initialSection]);
  const [trial, setTrial] = useState({ rows: [], totals: {}, balanced: true });
  const [journal, setJournal] = useState({ items: [], total: 0 });
  const [accounts, setAccounts] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [currentPeriod, setCurrentPeriod] = useState(currentPersianPeriod());
  const [busy, setBusy] = useState('');
  const [templates, setTemplates] = useState([]);
  const [chart, setChart] = useState({ analytics: [], costCenters: [] });
  const role = access.workspace?.role || 'viewer';
  const canWrite = ['owner', 'manager', 'accountant'].includes(role);
  const isOwner = role === 'owner';
  const period = currentPeriod;
  const periodState = periods.find((item) => item.period === period);
  const load = useCallback(async () => {
    try {
      const [nextTrial, nextJournal, nextAccounts, nextPeriods] = await Promise.all([
        api.trialBalance(), api.journal({ limit: 30 }), api.accountingAccounts(), api.accountingPeriods(),
      ]);
      setTrial(nextTrial); setJournal(nextJournal); setAccounts(nextAccounts.items); setPeriods(nextPeriods.items); setCurrentPeriod(nextPeriods.currentPeriod || currentPersianPeriod());
      // الگوها و ابعاد نباید نبودشان کل صفحهٔ حسابداری را از کار بیندازد.
      const [nextTemplates, nextChart] = await Promise.all([
        api.journalTemplates().catch(() => ({ items: [] })),
        api.chartOverview().catch(() => ({ analytics: [], costCenters: [] })),
      ]);
      setTemplates(nextTemplates.items || []); setChart(nextChart);
    } catch (error) { notify(error.message); }
  }, [notify]);
  useEffect(() => { load(); }, [load, access.workspace?.id]);
  const lock = async () => {
    if (!await askConfirm(`دورهٔ ${toPersianDigits(period.replace('-', '/'))} بسته شود؟ بعد از بستن، ثبت‌ها و اصلاحات این ماه تغییر نمی‌کنند.`, { confirmLabel: 'بستن دوره', danger: true })) return;
    setBusy('period');
    try { await api.lockAccountingPeriod(period); await load(); notify('دوره مالی بسته شد.'); }
    catch (error) { notify(error.message); }
    finally { setBusy(''); }
  };
  const reopen = async () => {
    const reason = await askText('دلیل بازگشایی را دقیق ثبت کن؛ این توضیح در سابقه حسابرسی می‌ماند.', '', { minLength: 8, multiline: true, confirmLabel: 'بازگشایی دوره' });
    if (!reason) return;
    setBusy('period');
    try { await api.reopenAccountingPeriod(period, reason); await load(); notify('دوره با ثبت دلیل بازگشایی شد.'); }
    catch (error) { notify(error.message); }
    finally { setBusy(''); }
  };
  const typeLabels = { asset: 'دارایی', liability: 'بدهی', equity: 'سرمایه', income: 'درآمد', expense: 'هزینه' };
  return <main className="mx-auto w-full max-w-[1240px] px-4 py-5">
    <div className="page-header"><h1>حسابداری و اسناد</h1><span className={`page-header-status ${trial.balanced ? '' : 'text-expense'}`}>{trial.balanced ? 'دفتر متوازن است' : 'دفتر متوازن نیست'}</span></div>
    <nav className="section-navigation" aria-label="بخش‌های حسابداری">{[
      ['journals', 'اسناد ثبت‌شده'], ...(canWrite ? [['entry', 'ثبت سند']] : []),
      ['payroll', 'حقوق و دستمزد'], ['period', 'دوره مالی'],
    ].map(([id, label]) => <button type="button" key={id} aria-current={section === id ? 'page' : undefined} onClick={() => { setSection(id); onSectionChange?.(id); }}>{label}</button>)}</nav>
    <div hidden={section !== 'journals'}><JournalExplorer revision={journal} workspaceId={access.workspace?.id} /></div>
    <div hidden={section !== 'period'}><section className="mt-5 rounded-xl border border-line bg-surface p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-extrabold">کنترل دوره جاری</h2><p className="mt-1 text-xs text-muted">ماه {toPersianDigits(period.replace('-', '/'))} هجری شمسی · {periodState?.status === 'locked' ? 'بسته' : 'باز'}</p></div>{isOwner && (periodState?.status === 'locked' ? <button disabled={busy} onClick={reopen} className="tap rounded-lg border border-expense px-4 text-sm font-bold text-expense"><RotateCcw size={17} className="ml-1 inline" />بازگشایی با دلیل</button> : <button disabled={busy} onClick={lock} className="tap rounded-lg bg-ink px-4 text-sm font-bold text-on-fill hover:bg-ink/90">بستن دوره</button>)}</div>{!isOwner && <p className="mt-3 rounded-lg bg-paper px-3 py-2 text-xs leading-6 text-muted">فقط مالک می‌تواند دوره را ببندد یا با ثبت دلیل باز کند.</p>}</section><YearClosePanel isOwner={isOwner} notify={notify} refresh={load} /></div>
    <div hidden={section !== 'payroll'}>{['owner', 'manager'].includes(role) && section === 'payroll' && <PersonnelPanel canManage notify={notify} />}<PayrollPanel canManage={['owner', 'manager'].includes(role)} notify={notify} /></div>
    <div hidden={section !== 'entry'}>{canWrite && <JournalGridPanel accounts={accounts} analytics={chart.analytics || []} costCenters={chart.costCenters || []} templates={templates} notify={notify} refresh={load} />}</div>
  </main>;
}

const APPROVAL_STYLE = {
  draft: 'border-line bg-surface text-muted',
  submitted: 'border-accent/40 bg-accent/10 text-accent',
  returned: 'border-expense/40 bg-expense/10 text-expense',
  approved: 'border-income/40 bg-income/10 text-income',
};

const EMPTY_GRID_ROW = { accountId: '', description: '', debit: '', credit: '', analyticId: '', costCenterId: '' };

const ACCOUNT_TYPE_LABELS = { asset: 'دارایی', liability: 'بدهی', equity: 'سرمایه', income: 'درآمد', expense: 'هزینه' };

/** نام کامل حساب سطر انتخاب‌شده، همان نوار پایین فرم سند در سپیدار و پارسیان: کد، نام، معین، نوع و ماهیت. */
export function accountFullName(account) {
  if (!account) return '';
  return [
    [account.code && toPersianDigits(account.code), account.name].filter(Boolean).join(' · '),
    account.chartCode ? `معین ${toPersianDigits(account.chartCode)} ${account.chartName || ''}`.trim() : '',
    ACCOUNT_TYPE_LABELS[account.type] || '',
    account.normalSide === 'debit' ? 'ماهیت بدهکار' : account.normalSide === 'credit' ? 'ماهیت بستانکار' : '',
  ].filter(Boolean).join('، ');
}

/**
 * فرم ثبت سند به چیدمان سپیدار و پارسیان (پروژهٔ دیزاین، ۲۲ آبان ۱۴۰۵): ردیف، حساب، شرح، تفصیلی،
 * مرکز هزینه، بدهکار و بستانکار در یک جدول بی‌قاب؛ جمع و اختلاف زیر همان ستون‌ها؛ نام کامل حساب
 * سطر فعال زیر جدول. کمک‌حسابدار روزی صدها ردیف می‌زند و باید بی‌ماوس کار کند:
 * Tab خانهٔ بعد، Enter یا ↓ سطر بعد، ↑ سطر قبل، Insert سطر تازه زیر همین سطر، Ctrl+Delete حذف سطر،
 * Ctrl+D کپی سطر بالا، Ctrl+Enter ثبت سند. در خانهٔ حساب، کد را بنویس و Tab بزن.
 */
function JournalGridPanel({ accounts, analytics, costCenters, templates, notify, refresh }) {
  const [memo, setMemo] = useState('');
  const [rows, setRows] = useState([{ ...EMPTY_GRID_ROW }, { ...EMPTY_GRID_ROW }]);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState([]);
  const [activeRow, setActiveRow] = useState(0);
  const gridRef = useRef(null);

  const postable = accounts.filter((item) => item.active !== 0);
  const accountOptions = ledgerAccountOptions(postable);
  const totals = rows.reduce((sum, row) => ({
    debit: sum.debit + Number(digitsOnly(row.debit) || 0),
    credit: sum.credit + Number(digitsOnly(row.credit) || 0),
  }), { debit: 0, credit: 0 });
  const difference = totals.debit - totals.credit;
  const balanced = totals.debit > 0 && difference === 0;
  const activeAccount = postable.find((item) => item.id === rows[activeRow]?.accountId);

  const update = (index, field, value) => setRows((current) => current.map((row, position) => (position === index ? { ...row, [field]: value } : row)));
  const focusCell = (rowIndex, field) => {
    requestAnimationFrame(() => {
      gridRef.current?.querySelector(`[data-cell="${rowIndex}-${field}"]`)?.focus();
    });
  };
  const insertRow = (after) => {
    setRows((current) => [...current.slice(0, after + 1), { ...EMPTY_GRID_ROW }, ...current.slice(after + 1)]);
    focusCell(after + 1, 'accountId');
  };
  const removeRow = (index) => {
    if (rows.length <= 2) return;
    setRows((current) => current.filter((_, position) => position !== index));
    focusCell(Math.max(0, Math.min(index, rows.length - 2)), 'accountId');
  };

  const onKeyDown = (event, index, field) => {
    const isSelect = event.target.tagName === 'SELECT';
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); submit(); return; }
    if (event.key === 'Insert') { event.preventDefault(); insertRow(index); return; }
    if (event.key === 'Delete' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); removeRow(index); return; }
    // کپی ردیف بالا — همان چیزی که در نرم‌افزارهای حسابداری با Ctrl+D انجام می‌شود.
    if (event.key.toLowerCase() === 'd' && (event.ctrlKey || event.metaKey) && index > 0) {
      event.preventDefault();
      setRows((current) => current.map((row, position) => (position === index ? { ...current[index - 1] } : row)));
      return;
    }
    // پیکان بالا و پایین در فهرست بازشو مقدار را عوض می‌کند؛ آن‌جا جابه‌جایی سطر فقط با Enter است.
    if (event.key === 'Enter' || (!isSelect && event.key === 'ArrowDown')) {
      event.preventDefault();
      if (index === rows.length - 1) { setRows((current) => [...current, { ...EMPTY_GRID_ROW }]); focusCell(index + 1, event.key === 'Enter' ? 'accountId' : field); }
      else focusCell(index + 1, field);
      return;
    }
    if (!isSelect && event.key === 'ArrowUp' && index > 0) { event.preventDefault(); focusCell(index - 1, field); }
  };
  const cell = (index, field) => ({ 'data-cell': `${index}-${field}`, onKeyDown: (event) => onKeyDown(event, index, field), onFocus: () => setActiveRow(index) });

  const applyTemplate = (templateId) => {
    const template = templates.find((item) => item.id === templateId);
    if (!template) return;
    setMemo(template.memo || template.name);
    setRows(template.lines.map((line) => ({
      accountId: line.accountId, description: line.description || '',
      debit: line.debit ? String(line.debit) : '', credit: line.credit ? String(line.credit) : '',
      analyticId: line.analyticId || '', costCenterId: line.costCenterId || '',
    })));
  };

  const submit = async () => {
    setErrors([]);
    const lines = rows
      .filter((row) => row.accountId && (digitsOnly(row.debit) || digitsOnly(row.credit)))
      .map((row) => ({
        accountId: row.accountId,
        debit: Number(digitsOnly(row.debit) || 0),
        credit: Number(digitsOnly(row.credit) || 0),
        description: row.description,
        analyticId: row.analyticId || null,
        costCenterId: row.costCenterId || null,
      }));
    if (lines.length < 2) { notify('سند باید حداقل دو آرتیکل با مبلغ داشته باشد.'); return; }
    if (!balanced) { notify('جمع بدهکار و بستانکار برابر نیست.'); return; }
    setBusy(true);
    try {
      const result = await api.journalBatch([{ memo: memo || 'سند دستی', lines }]);
      notify(`سند شمارهٔ ${toPersianDigits(result.documentNumbers[0])} به‌شکل پیش‌نویس ثبت شد.`);
      setRows([{ ...EMPTY_GRID_ROW }, { ...EMPTY_GRID_ROW }]);
      setMemo('');
      setActiveRow(0);
      await refresh();
      focusCell(0, 'accountId');
    } catch (error) {
      setErrors(error.details?.errors || [{ message: error.message }]);
      notify(error.message);
    }
    setBusy(false);
  };

  return <section className="mt-4">
    <div className="flex flex-wrap items-end gap-3">
      <label className="min-w-[240px] flex-1 text-[12px] text-muted">شرح سند
        <input value={memo} onChange={(event) => setMemo(event.target.value)} className="tap mt-1 block w-full rounded-lg border border-line bg-surface px-3 text-[13px] text-ink" />
      </label>
      {templates.length > 0 && <label className="text-[12px] text-muted">الگوی سند
        <select onChange={(event) => applyTemplate(event.target.value)} value="" className="tap mt-1 block rounded-lg border border-line bg-surface px-2 text-[13px] text-ink">
          <option value="">— انتخاب —</option>
          {templates.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>}
    </div>

    <div ref={gridRef} className="journal-grid mt-3 rounded-lg border border-line bg-surface">
      <table className="w-full min-w-[880px] table-fixed text-right text-[13px]">
        <caption className="sr-only">سطرهای سند</caption>
        <thead><tr>
          <th className="w-10 text-center">ردیف</th>
          <th className="w-[24%]">حساب</th>
          <th>شرح</th>
          <th className="w-36">تفصیلی</th>
          <th className="w-32">مرکز هزینه</th>
          <th className="w-32 text-left">بدهکار</th>
          <th className="w-32 text-left">بستانکار</th>
          <th className="w-9"><span className="sr-only">حذف سطر</span></th>
        </tr></thead>
        <tbody>
          {rows.map((row, index) => <tr key={index} className={index === activeRow ? 'is-active' : ''}>
            <td className="numbers text-center text-muted">{toPersianDigits(index + 1)}</td>
            <td><SearchPicker className="journal-picker" value={row.accountId} onChange={(value) => update(index, 'accountId', value)} options={accountOptions}
              ariaLabel={`حساب سطر ${index + 1}`} placeholder="کد یا نام حساب" inputProps={cell(index, 'accountId')} /></td>
            <td><input aria-label={`شرح سطر ${index + 1}`} value={row.description} onChange={(event) => update(index, 'description', event.target.value)} {...cell(index, 'description')} className="journal-cell" /></td>
            <td><select aria-label={`تفصیلی سطر ${index + 1}`} value={row.analyticId} onChange={(event) => update(index, 'analyticId', event.target.value)} {...cell(index, 'analyticId')} className="journal-cell"><option value="">—</option>{analytics.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></td>
            <td><select aria-label={`مرکز هزینه سطر ${index + 1}`} value={row.costCenterId} onChange={(event) => update(index, 'costCenterId', event.target.value)} {...cell(index, 'costCenterId')} className="journal-cell"><option value="">—</option>{costCenters.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></td>
            <td><input aria-label={`بدهکار سطر ${index + 1}`} inputMode="numeric" value={row.debit ? formatAmount(Number(row.debit)) : ''} onChange={(event) => update(index, 'debit', digitsOnly(event.target.value))} {...cell(index, 'debit')} className="journal-cell numbers text-left" /></td>
            <td><input aria-label={`بستانکار سطر ${index + 1}`} inputMode="numeric" value={row.credit ? formatAmount(Number(row.credit)) : ''} onChange={(event) => update(index, 'credit', digitsOnly(event.target.value))} {...cell(index, 'credit')} className="journal-cell numbers text-left" /></td>
            <td className="text-center">{rows.length > 2 && <button type="button" tabIndex={-1} onClick={() => removeRow(index)} aria-label={`حذف سطر ${index + 1}`} className="journal-remove"><X size={14} aria-hidden="true" /></button>}</td>
          </tr>)}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={5} className="text-muted">جمع</td>
            <td className="numbers text-left font-semibold">{formatAmount(totals.debit)}</td>
            <td className="numbers text-left font-semibold">{formatAmount(totals.credit)}</td>
            <td />
          </tr>
          <tr>
            <td colSpan={5} className="text-muted">اختلاف</td>
            {/* اختلاف زیر ستونی می‌نشیند که کم دارد: بدهکار بیشتر است، پس بستانکار کم دارد. */}
            <td className={`numbers text-left ${difference < 0 ? 'font-semibold text-expense' : 'text-muted'}`}>{difference < 0 ? formatAmount(-difference) : '—'}</td>
            <td className={`numbers text-left ${difference > 0 ? 'font-semibold text-expense' : 'text-muted'}`}>{difference > 0 ? formatAmount(difference) : '—'}</td>
            <td />
          </tr>
        </tfoot>
      </table>
    </div>

    <p className="journal-status" aria-live="polite">
      <span className="text-muted">سطر <span className="numbers">{toPersianDigits(activeRow + 1)}</span>:</span>{' '}
      {activeAccount ? accountFullName(activeAccount) : <span className="text-muted">حسابی انتخاب نشده</span>}
    </p>

    <div className="mt-3 flex flex-wrap items-center gap-3">
      <button type="button" disabled={busy || !balanced} onClick={submit} className="tap rounded-lg bg-accent px-4 text-[13px] font-semibold text-on-fill disabled:opacity-45 hover:bg-accent/90 active:bg-accent/80">{busy ? 'در حال ثبت…' : 'ثبت پیش‌نویس سند'}</button>
      <button type="button" onClick={() => insertRow(rows.length - 1)} className="tap rounded-lg border border-line bg-surface px-3 text-[13px] font-semibold hover:text-ink">افزودن سطر</button>
      {balanced && <span className="text-[13px] text-muted">سند متوازن است</span>}
    </div>
    <p className="journal-keys">
      <span><kbd>Tab</kbd> خانهٔ بعد</span><span><kbd>Enter</kbd> سطر بعد</span><span><kbd>Insert</kbd> سطر تازه</span>
      <span><kbd>Ctrl</kbd>+<kbd>Delete</kbd> حذف سطر</span><span><kbd>Ctrl</kbd>+<kbd>D</kbd> کپی سطر بالا</span><span><kbd>Ctrl</kbd>+<kbd>Enter</kbd> ثبت</span>
    </p>

    {errors.length > 0 && <ul role="alert" className="mt-3 space-y-1 rounded-lg border border-expense/40 bg-expense/5 p-3 text-[12px] leading-6 text-expense">
      {errors.map((item, index) => <li key={index}>{item.position ? `سند ${toPersianDigits(item.position)}: ` : ''}{item.message}</li>)}
    </ul>}
  </section>;
}

/** کارتابل سند: چه چیزی پیش‌نویس است، چه چیزی منتظر کنترل و چه چیزی برگشت خورده. */
export function JournalWorklistPanel({ worklist, canApprove, notify, refresh }) {
  const [busy, setBusy] = useState('');
  const summary = worklist?.summary;

  const move = async (id, state) => {
    const reason = state === 'returned' ? await askText('دلیل برگشت سند (حداقل ۱۰ نویسه):', '', { minLength: 10, multiline: true, confirmLabel: 'برگشت سند' }) : '';
    if (state === 'returned' && !reason) return;
    setBusy(id);
    try { await api.setJournalApproval(id, state, reason || ''); await refresh(); notify('وضعیت سند به‌روز شد.'); }
    catch (error) { notify(error.message); }
    setBusy('');
  };

  if (!summary) return null;
  return <section className="mt-5 rounded-xl border border-line bg-surface p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="font-bold">کارتابل سند</p>
      <div className="flex flex-wrap gap-1.5 text-[12px]">
        {['draft', 'submitted', 'returned'].map((state) => <span key={state} className={`rounded border px-2 py-0.5 font-bold ${APPROVAL_STYLE[state]}`}>
          {worklist.states.find((item) => item.id === state)?.label}: <span className="numbers">{toPersianDigits(summary[state])}</span>
        </span>)}
      </div>
    </div>

    {canApprove && worklist.checkers?.soloChecker && <p className="mt-3 rounded-lg border border-line bg-paper px-3 py-2 text-[12px] leading-6 text-muted">
      این دفتر کنترل‌کنندهٔ دیگری ندارد، پس می‌توانی سند خودت را تأیید کنی؛ هر خودتأییدی در Audit Log ثبت می‌شود.
      برای تفکیک واقعی ثبت‌کننده و کنترل‌کننده، یک عضو با نقش مدیر اضافه کن.
    </p>}

    {summary.clear && <p className="mt-3 text-[13px] text-income">هیچ سندی در جریان نمانده است.</p>}

    {!summary.clear && <div className="mt-3 divide-y divide-line">
      {worklist.items.map((item) => <article key={item.id} className="flex flex-wrap items-center gap-3 py-3">
        <span className={`rounded border px-2 py-0.5 text-xs font-bold ${APPROVAL_STYLE[item.approvalState]}`}>{item.approvalLabel}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-bold">سند <span className="numbers">{toPersianDigits(item.documentNumber || '—')}</span> · {toPersianDigits(item.memo || 'بدون شرح')}</p>
          <p className="mt-0.5 text-xs text-muted">{persianDate(item.occurredAt)} · <span className="numbers">{formatAmount(item.total)}</span> {unitLabel()}</p>
          {item.returnReason && <p className="mt-1 text-xs leading-5 text-expense">دلیل برگشت: {item.returnReason}</p>}
        </div>
        <div className="flex gap-1.5">
          {['draft', 'returned'].includes(item.approvalState) && <button disabled={busy === item.id} onClick={() => move(item.id, 'submitted')} className="tap rounded-lg border border-line bg-paper px-3 text-[12px] font-bold hover:bg-paper hover:text-ink">ارسال برای کنترل</button>}
          {item.approvalState === 'submitted' && canApprove && <>
            <button disabled={busy === item.id} onClick={() => move(item.id, 'approved')} className="tap rounded-lg bg-accent px-3 text-[12px] font-bold text-on-fill hover:bg-accent/90 active:bg-accent/80">تأیید</button>
            <button disabled={busy === item.id} onClick={() => move(item.id, 'returned')} className="tap rounded-lg border border-expense/50 px-3 text-[12px] font-bold text-expense">برگشت</button>
          </>}
          {item.approvalState === 'submitted' && !canApprove && <span className="text-xs text-muted">کنترل با نقش مدیر است</span>}
        </div>
      </article>)}
    </div>}
  </section>;
}
