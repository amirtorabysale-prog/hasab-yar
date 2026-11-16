// برگهٔ «تطبیق بانک»: ورود صورت‌حساب بانک یا صندوق، بررسی ردیف‌ها و قواعد تأییدشده.
//
// از src/features/ledger/LedgerPage.jsx جدا شد. ۲۲ آبان ۱۴۰۵ (پروژهٔ دیزاین): ردیف‌ها به الگوی
// «فهرست کار» صف حسابدار رفتند — یک سطر جدول برای هر ردیف بانک، پیشنهاد تطبیق کنار مبلغ، و پذیرفتن
// پیشنهاد اول با «تیک حسابرسی». کار مفصل (پیشنهادهای دیگر، ثبت در دفتر، قانون، کنارگذاری) زیر همان
// سطر باز می‌شود و دلیل‌ها در خود سطر نوشته می‌شوند، نه در پنجرهٔ prompt مرورگر.

import BankVoicePanel from './BankVoicePanel.jsx';
import { ChevronLeft, Landmark, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { formatAmount, toPersianDigits } from '../../lib/format.js';
import { AuditTick, AuditTickMark } from '../../components/AuditTick.jsx';

const shortDate = (value) => new Intl.DateTimeFormat('fa-IR-u-ca-persian').format(new Date(value));
const fallbackCategory = (line) => (line.direction === 'income' ? 'سایر درآمدها' : 'سایر هزینه‌ها');

/** آنچه کنار مبلغ هر ردیف گفته می‌شود: نتیجه، پیشنهاد تطبیق، پیشنهاد قانون، یا اینکه کاری لازم است. */
export function reconciliationHint(line) {
  if (line.status === 'matched') return line.resolutionNote || 'تطبیق‌شده';
  if (line.status === 'ignored') return line.resolutionNote ? `کنار گذاشته شد: ${line.resolutionNote}` : 'کنار گذاشته شد';
  const top = line.candidates?.[0];
  if (top) return `${top.category} · ${shortDate(top.occurredAt)} · ${toPersianDigits(top.score)}٪`;
  if (line.ruleSuggestion) return `قانون «${line.ruleSuggestion.pattern}» ← ${line.ruleSuggestion.category}`;
  return 'تراکنش مشابهی در دفتر نیست';
}

export function ReconciliationPanel({ accounts = [], categories = [], notify, refresh }) {
  const eligibleAccounts = accounts.filter((account) => account.active && ['cash', 'bank', 'wallet'].includes(account.kind));
  const [imports, setImports] = useState([]);
  const [detail, setDetail] = useState(null);
  const [file, setFile] = useState(null);
  const [accountId, setAccountId] = useState(eligibleAccounts[0]?.id || 'cash');
  const [lineCategories, setLineCategories] = useState({});
  const [rules, setRules] = useState([]);
  const [busy, setBusy] = useState(false);
  const [openLine, setOpenLine] = useState('');
  const [ticking, setTicking] = useState('');
  // فرم کوچک زیر هر ردیف: «کنارگذاری» دلیل می‌خواهد و «ساخت قانون» عبارت ثابت شرح بانک.
  const [form, setForm] = useState({ lineId: '', kind: '', text: '' });
  const loadImports = useCallback(async () => { const result = await api.reconciliationImports(); setImports(result.items); }, []);
  const loadRules = useCallback(async () => { const result = await api.automationRules('bank_description'); setRules(result.items); }, []);
  useEffect(() => { Promise.all([loadImports(), loadRules()]).catch((error) => notify(error.message)); }, [loadImports, loadRules, notify]);
  const open = async (id) => { setBusy(true); setOpenLine(''); try { setDetail((await api.reconciliationImport(id)).item); } catch (error) { notify(error.message); } finally { setBusy(false); } };
  const upload = async (event) => {
    event.preventDefault();
    if (!file) return notify('فایل CSV را انتخاب کن.');
    setBusy(true);
    try { const result = await api.importBankStatement(file, accountId); setDetail(result.item); setFile(null); await loadImports(); notify(`صورت‌حساب با قالب «${result.item.formatName}» وارد شد.`); }
    catch (error) { notify(error.message); }
    finally { setBusy(false); }
  };
  const applyResult = async (promise, message) => {
    setBusy(true);
    try { const result = await promise; setDetail(result.item); await loadImports(); refresh(); notify(message); setForm({ lineId: '', kind: '', text: '' }); return true; }
    catch (error) { notify(error.message); return false; }
    finally { setBusy(false); }
  };
  const categoryOf = (line) => lineCategories[line.id] || line.ruleSuggestion?.category || fallbackCategory(line);
  const match = (lineId, transactionId) => applyResult(api.matchReconciliationLine(lineId, transactionId), 'ردیف با تراکنش موجود تطبیق شد.');
  const tick = async (line) => {
    setTicking(line.id);
    const done = await match(line.id, line.candidates[0].id);
    if (!done) setTicking('');
  };
  const create = (line) => applyResult(api.createFromReconciliationLine(line.id, categoryOf(line)), 'تراکنش ساخته و ردیف تطبیق شد.');
  const ignore = (line) => applyResult(api.ignoreReconciliationLine(line.id, form.text.trim()), 'ردیف با دلیل ثبت‌شده کنار گذاشته شد.');
  const learn = async (line) => {
    const pattern = form.text.trim();
    if (!pattern) return;
    try {
      await api.saveAutomationRule({ source: 'bank_description', pattern, type: line.direction, category: categoryOf(line), accountId: detail.accountId });
      await loadRules(); setDetail((await api.reconciliationImport(detail.id)).item); setForm({ lineId: '', kind: '', text: '' }); notify('قانون با تأیید تو ذخیره شد.');
    } catch (error) { notify(error.message); }
  };
  const startForm = (line, kind) => setForm(form.lineId === line.id && form.kind === kind ? { lineId: '', kind: '', text: '' } : { lineId: line.id, kind, text: kind === 'rule' ? (line.description || '').slice(0, 40) : '' });
  const removeRule = async (id) => { try { await api.deleteAutomationRule(id); await loadRules(); notify('قانون بانکی حذف شد.'); } catch (error) { notify(error.message); } };
  const close = () => applyResult(api.closeReconciliation(detail.id), 'تطبیق این دوره بسته شد.');
  const editable = detail?.status === 'open';

  return <section className="mt-5 space-y-6">
    <BankVoicePanel accounts={accounts} notify={notify} refresh={refresh} />
    <div className="rounded-lg border border-line bg-surface p-4">
      <div className="flex items-start gap-3"><Landmark className="mt-1 shrink-0 text-muted" size={20} /><div><h2 className="font-semibold">ورود صورت‌حساب بانک یا صندوق</h2><p className="mt-1 text-xs leading-6 text-muted">عنوان ستون‌های CSV به‌صورت خودکار نگاشت می‌شود؛ تاریخ شمسی/میلادی و اعداد فارسی پشتیبانی می‌شوند. <a href="/bank-statement-template.csv" download className="font-semibold text-accent underline">فایل نمونه</a></p></div></div>
      <form onSubmit={upload} className="mt-4 grid gap-2 sm:grid-cols-[180px_minmax(0,1fr)_150px]"><select aria-label="حساب بانکی" value={accountId} onChange={(event) => setAccountId(event.target.value)} className="tap rounded-lg border border-line bg-paper px-3">{eligibleAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select><label className="flex min-h-12 cursor-pointer items-center rounded-lg border border-dashed border-muted/60 bg-paper px-3 text-sm"><input type="file" accept=".csv,text/csv" onChange={(event) => setFile(event.target.files?.[0] || null)} className="sr-only" /><span className="truncate">{file?.name || 'انتخاب فایل CSV'}</span></label><button disabled={busy || !eligibleAccounts.length} className="tap rounded-lg bg-accent font-semibold text-on-fill disabled:opacity-40 hover:bg-accent/90 active:bg-accent/80">ورود و بررسی</button></form>
      <p className="mt-2 text-xs text-muted">فایل بانکی فقط روی سرور حساب‌یار پردازش می‌شود و برای OCR یا هوش مصنوعی ارسال نمی‌شود.</p>
    </div>
    {imports.length > 0 && <div><div className="mb-2 flex items-center justify-between"><h2 className="font-semibold">دوره‌های واردشده</h2><span className="text-xs text-muted">{toPersianDigits(imports.length)} فایل</span></div><div className="scrollbar-none flex gap-2 overflow-x-auto pb-1">{imports.map((item) => <button key={item.id} onClick={() => open(item.id)} aria-pressed={detail?.id === item.id} className={`min-w-[220px] rounded-lg border p-3 text-right ${detail?.id === item.id ? 'border-ink/70' : 'border-line'} bg-surface hover:text-ink`}><span className="block truncate text-sm font-semibold">{item.accountName}</span><span className="mt-1 block truncate text-xs text-muted">{item.fileName} · {item.formatName}</span><span className="numbers mt-2 block text-xs">{toPersianDigits(item.matchedCount + item.ignoredCount)} از {toPersianDigits(item.rowCount)} بررسی‌شده</span></button>)}</div></div>}
    {detail && <div className="space-y-4">
      {detail.importWarnings?.length > 0 && <p className="text-xs leading-6 text-muted"><b className="text-ink">نتیجهٔ تشخیص {detail.formatName}:</b> {detail.importWarnings.join(' ')}</p>}
      {/* رنگ فقط برای آنچه کار دارد: ردیف باقی‌مانده و اختلاف با دفتر. صفر بی‌رنگ است. */}
      <div className="stat-strip">
        <div><p className="text-xs text-muted">ردیف‌ها</p><b className="numbers mt-1 block">{toPersianDigits(detail.rowCount)}</b></div>
        <div><p className="text-xs text-muted">باقی‌مانده</p><b className={`numbers mt-1 block ${detail.unmatchedCount ? 'text-expense' : ''}`}>{toPersianDigits(detail.unmatchedCount)}</b></div>
        <div><p className="text-xs text-muted">مانده بانک</p><b className="numbers mt-1 block">{detail.statementBalance == null ? '—' : formatAmount(detail.statementBalance)}</b></div>
        <div><p className="text-xs text-muted">اختلاف با دفتر</p><b className={`numbers mt-1 block ${detail.difference ? 'text-expense' : ''}`}>{detail.difference == null ? 'نامشخص' : formatAmount(detail.difference)}</b></div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="font-semibold">ردیف‌های {detail.accountName}</h2><p className="mt-1 text-xs text-muted">{shortDate(detail.periodStart)} تا {shortDate(detail.periodEnd)}</p></div>
        {editable ? <button disabled={busy || !detail.canClose} onClick={close} className="tap rounded-lg bg-ink px-4 text-sm font-semibold text-on-fill disabled:opacity-35 hover:bg-ink/90">بستن تطبیق</button>
          : <span className="page-header-status"><AuditTickMark size={14} done />&nbsp;تطبیق بسته شده</span>}
      </div>
      {editable && detail.blockingReasons?.length > 0 && <p className="text-xs leading-6 text-expense"><b>بستن دوره ممکن نیست:</b> {detail.blockingReasons.join(' ')}</p>}

      <div className="overflow-hidden rounded-lg border border-line bg-surface">
        <table className="queue-table w-full table-fixed text-right text-[13px]">
          <caption className="sr-only">ردیف‌های صورت‌حساب</caption>
          <thead><tr>
            <th className="hidden w-[6.5rem] px-3 sm:table-cell">تاریخ</th>
            <th className="px-3">شرح بانک</th>
            <th className="hidden w-[34%] px-3 md:table-cell">تطبیق یا پیشنهاد</th>
            <th className="w-[8.5rem] px-3 text-left">مبلغ</th>
            <th className="w-12 px-2"><span className="sr-only">تطبیق</span></th>
          </tr></thead>
          <tbody>{detail.lines.map((line) => {
            const actionable = line.status === 'unmatched' && editable;
            const isOpen = openLine === line.id && actionable;
            const toggle = () => actionable && setOpenLine(isOpen ? '' : line.id);
            const detailId = `recon-${line.id}`;
            return [
              <tr key={line.id} className={`queue-row${isOpen ? ' is-open' : ''}${actionable ? '' : ' cursor-default'}`} onClick={(event) => { if (!event.target.closest('button, select, input, a')) toggle(); }}>
                <td className="numbers hidden whitespace-nowrap text-muted sm:table-cell">{shortDate(line.occurredAt)}</td>
                <td className="queue-text">
                  {actionable
                    ? <button type="button" aria-expanded={isOpen} aria-controls={detailId} onClick={toggle} className="queue-open"><ChevronLeft size={14} aria-hidden="true" className="queue-chevron" /><span className="truncate">{line.description || 'بدون شرح بانکی'}</span></button>
                    : <span className={`block truncate ${line.status === 'ignored' ? 'text-muted line-through decoration-line' : ''}`}>{line.description || 'بدون شرح بانکی'}</span>}
                  {line.reference && <span className="numbers block truncate text-[12px] text-muted">پیگیری {toPersianDigits(line.reference)}</span>}
                </td>
                <td className="queue-reason hidden md:table-cell"><span className="block truncate" title={reconciliationHint(line)}>{reconciliationHint(line)}</span></td>
                <td className="numbers whitespace-nowrap text-left">{line.direction === 'income' ? '+' : '−'} {formatAmount(line.amount)}</td>
                <td className="queue-action">
                  {line.status === 'matched' ? <span className="inline-grid text-accent" role="img" aria-label="تطبیق‌شده"><AuditTickMark done /></span>
                    : actionable && line.candidates?.length > 0 ? <AuditTick label={`تطبیق با پیشنهاد اول: ${reconciliationHint(line)}`} done={ticking === line.id} disabled={busy} onClick={() => tick(line)} />
                      : null}
                </td>
              </tr>,
              isOpen && <tr key={`${line.id}-detail`} id={detailId} className="queue-detail"><td colSpan={5}>
                <div className="rq-step space-y-3 py-3">
                  {line.ruleSuggestion && <p className="text-[13px]">قانون «{line.ruleSuggestion.pattern}» دستهٔ <b>{line.ruleSuggestion.category}</b> را پیشنهاد می‌دهد.</p>}
                  {line.candidates.length > 0 && <div>
                    <p className="text-[12px] font-semibold text-muted">تراکنش‌های مشابه در دفتر</p>
                    <ul className="mt-1 divide-y divide-line rounded-lg border border-line">{line.candidates.map((candidate) => <li key={candidate.id} className="flex items-center gap-3 px-3 py-2">
                      <div className="min-w-0 flex-1"><p className="text-[13px]">{candidate.category} · <span className="numbers">{shortDate(candidate.occurredAt)}</span> · <span className="numbers">{toPersianDigits(candidate.score)}٪</span></p><p className="text-[12px] leading-5 text-muted">{candidate.reasons.join(' ')}</p></div>
                      <AuditTick label={`تطبیق با ${candidate.category}`} disabled={busy} onClick={() => match(line.id, candidate.id)} />
                    </li>)}</ul>
                  </div>}
                  <div className="flex flex-wrap items-center gap-2">
                    <select aria-label="دستهٔ ثبت در دفتر" value={categoryOf(line)} onChange={(event) => setLineCategories({ ...lineCategories, [line.id]: event.target.value })} className="tap min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-sm">{categories.filter((category) => category.type === line.direction).map((category) => <option key={category.id}>{category.name}</option>)}</select>
                    <button disabled={busy} onClick={() => create(line)} className="tap rounded-lg bg-accent px-3 text-[13px] font-semibold text-on-fill hover:bg-accent/90 active:bg-accent/80">ثبت در دفتر</button>
                    <button disabled={busy || !line.description} aria-expanded={form.lineId === line.id && form.kind === 'rule'} onClick={() => startForm(line, 'rule')} className="tap rounded-lg border border-line px-3 text-[13px] font-semibold hover:text-ink">ساخت قانون</button>
                    <button disabled={busy} aria-expanded={form.lineId === line.id && form.kind === 'ignore'} onClick={() => startForm(line, 'ignore')} className="tap rounded-lg border border-line px-3 text-[13px] font-semibold text-muted hover:text-ink">کنارگذاری</button>
                  </div>
                  {form.lineId === line.id && form.kind === 'rule' && <div className="rq-step flex flex-wrap items-end gap-2">
                    <label className="min-w-[220px] flex-1 text-[12px] font-semibold text-muted">عبارت ثابت و کوتاه داخل شرح بانک
                      <input autoFocus value={form.text} onChange={(event) => setForm({ ...form, text: event.target.value })} className="tap mt-1 block w-full rounded-lg border border-line bg-surface px-3 text-[13px] font-normal text-ink" /></label>
                    <button disabled={busy || !form.text.trim()} onClick={() => learn(line)} className="tap rounded-lg border border-accent px-3 text-[13px] font-semibold text-accent disabled:opacity-40">ذخیرهٔ قانون ← {categoryOf(line)}</button>
                  </div>}
                  {form.lineId === line.id && form.kind === 'ignore' && <div className="rq-step flex flex-wrap items-end gap-2">
                    {/* کنارگذاری پاک کردن نیست: ردیف با دلیلش در سابقهٔ تطبیق می‌ماند. سرور دست‌کم ۵ نویسه می‌خواهد. */}
                    <label className="min-w-[220px] flex-1 text-[12px] font-semibold text-muted">چرا این ردیف نباید وارد دفتر شود؟
                      <input autoFocus value={form.text} onChange={(event) => setForm({ ...form, text: event.target.value })} className="tap mt-1 block w-full rounded-lg border border-line bg-surface px-3 text-[13px] font-normal text-ink" /></label>
                    <button disabled={busy || form.text.trim().length < 5} onClick={() => ignore(line)} className="tap rounded-lg border border-line px-3 text-[13px] font-semibold disabled:opacity-40">ثبت کنارگذاری</button>
                  </div>}
                </div>
              </td></tr>,
            ];
          })}</tbody>
        </table>
      </div>
    </div>}
    {rules.length > 0 && <div><h3 className="font-semibold">قواعد تأییدشدهٔ بانکی</h3><div className="mt-2 flex flex-wrap gap-2">{rules.map((rule) => <span key={rule.id} className="inline-flex items-center gap-2 rounded-md border border-line bg-surface px-2 py-1.5 text-xs">{rule.pattern} ← {rule.category}<button onClick={() => removeRule(rule.id)} aria-label={`حذف قانون ${rule.pattern}`} className="text-muted hover:text-expense"><X size={14} /></button></span>)}</div></div>}
    {!imports.length && !detail && <p className="py-8 text-center text-sm text-muted">هنوز صورت‌حسابی وارد نشده است.</p>}
  </section>;
}
