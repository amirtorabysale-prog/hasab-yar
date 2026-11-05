import { useEffect, useState } from 'react';
import { useSheetA11y } from '../../components/sheetA11y.js';
import { api } from '../../lib/api.js';
import { formatAmount, persianDate, toPersianDigits, unitLabel } from '../../lib/format.js';
import { matchOpenCheques } from '../../../shared/chequeSpeech.js';
import { pickBankAccount } from '../../../shared/banks.js';

const TITLES = { clear: 'وصول یا پاسِ کدام چک؟', deposit: 'کدام چک به بانک سپرده شد؟', bounce: 'کدام چک برگشت خورد؟', endorse: 'کدام چک واگذار شد؟' };
const DONE = { clear: 'وصول شد و به حساب نشست.', deposit: 'به بانک سپرده شد؛ تا وصول سندی نمی‌خورد.', bounce: 'برگشتی ثبت شد و طلب یا بدهی دوباره باز شد.', endorse: 'واگذار شد و بدهی ما به گیرنده کم شد.' };

/**
 * کار با چکی که در دفتر چک‌ها هست — مسیر بی‌AI («چک ۱۶۰ میلیونی تابان بافت وصول شد»).
 *
 * همان قاعدهٔ مسیر فهم: چک‌های بازِ هم‌نام و هم‌مبلغ نشان داده می‌شوند و هیچ‌کدام خودکار
 * انتخاب نمی‌شود — حتی وقتی یکی است. چکی که در دفتر نیست وصول یا برگشت نمی‌خورد؛ گفته به صف
 * حسابدار می‌رود.
 */
export function ChequeActionSheet({ draft, accounts = [], close, notify, onDone, queueReview }) {
  const sheetRef = useSheetA11y(close);
  const [cheques, setCheques] = useState(null);
  const [selectedId, setSelectedId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [endorsee, setEndorsee] = useState(draft.endorsee || '');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const statuses = draft.action === 'deposit' || draft.action === 'endorse' ? ['open'] : ['open', 'deposited'];
    Promise.all(statuses.map((status) => api.cheques({ status }).then((response) => response.items || []).catch(() => [])))
      .then((lists) => { if (!cancelled) setCheques(lists.flat()); });
    return () => { cancelled = true; };
  }, [draft.action]);

  const { exact, sameParty } = matchOpenCheques(cheques || [], { direction: draft.direction, amount: draft.amount, name: draft.name });
  const selected = exact.find((cheque) => cheque.id === selectedId) || null;
  const banks = accounts.filter((account) => account.active !== false && account.kind === 'bank');
  const needsAccount = draft.action === 'clear' || draft.action === 'deposit';
  const chosenAccount = accountId || (selected ? pickBankAccount(banks, draft.bankId)?.id || selected.defaultAccountId || '' : '');

  const submit = async () => {
    if (!selected || (needsAccount && !chosenAccount) || (draft.action === 'endorse' && !endorsee.trim())) return;
    setBusy(true);
    try {
      if (draft.action === 'clear') await api.clearCheque(selected.id, { accountId: chosenAccount });
      else if (draft.action === 'bounce') await api.bounceCheque(selected.id, {});
      else if (draft.action === 'deposit') await api.chequeAction(selected.id, 'deposit', { accountId: chosenAccount });
      else await api.chequeAction(selected.id, 'transfer', { counterpartyName: endorsee.trim() });
      notify(`چک ${selected.counterpartyName} ${DONE[draft.action]}`);
      await onDone?.();
      close();
    } catch (error) { notify(error.message); } finally { setBusy(false); }
  };

  return <div ref={sheetRef} className="fixed inset-0 z-[77] flex items-end justify-center bg-scrim/40 backdrop-blur-[2px]">
    <section role="dialog" aria-modal="true" aria-label="کار با چک" className="sheet-in w-full max-w-[560px] rounded-t-2xl bg-paper p-4 pb-[calc(env(safe-area-inset-bottom)+20px)] shadow-2xl">
      <div className="mx-auto mb-4 h-1 w-11 rounded-full bg-line" />
      <span className="rounded-full bg-accent/10 px-2 py-1 text-xs font-extrabold text-accent">چک</span>
      <h2 className="mt-3 text-xl font-extrabold">{TITLES[draft.action]}</h2>
      <blockquote className="mt-3 rounded-lg border border-line bg-surface px-3 py-3 text-sm text-muted">«{draft.transcript}»</blockquote>

      {cheques === null && <p className="mt-4 text-sm text-muted">در حال خواندن دفتر چک‌ها…</p>}
      {cheques !== null && !exact.length && <>
        <p className="mt-4 rounded-lg bg-accent/5 px-3 py-3 text-[12px] leading-6 text-accent">
          چکِ بازی{draft.amount ? ` ${formatAmount(draft.amount)} ${unitLabel()}ی` : ''}{draft.name ? ` «${draft.name}»` : ''} در دفتر چک‌ها پیدا نشد.
          {sameParty.length > 0 && ` چک‌های بازِ همین طرف: ${sameParty.slice(0, 4).map((cheque) => `${formatAmount(cheque.amount)} (سررسید ${persianDate(cheque.dueAt)})`).join('، ')}.`}
          {' '}چکی که در دفتر نیست وصول، برگشت یا واگذار نمی‌شود؛ گفته را به صف حسابدار بفرست یا اول چک را در «چک‌ها» ثبت کن.
        </p>
        {queueReview && <button disabled={busy} className="tap mt-3 w-full rounded-lg border border-accent p-3 font-bold text-accent" onClick={async () => { setBusy(true); try { await queueReview(draft); } finally { setBusy(false); } }}>ارسال گفته به صف حسابدار</button>}
      </>}

      {exact.length > 1 && <p className="mt-4 text-[12px] leading-6 text-expense">{toPersianDigits(exact.length)} چکِ باز با این مشخصات هست؛ خودت انتخاب کن — حساب‌یار حدس نمی‌زند.</p>}
      <div className="mt-3 space-y-2">
        {exact.map((cheque) => <button key={cheque.id} onClick={() => setSelectedId(cheque.id)}
          className={`tap flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-3 text-right ${selectedId === cheque.id ? 'border-accent bg-accent/10' : 'border-line bg-surface'}`}>
          <span className="min-w-0">
            <b className="block truncate text-sm">{cheque.direction === 'receivable' ? 'دریافتی از' : 'پرداختی به'} {cheque.counterpartyName}</b>
            <span className="mt-0.5 block text-xs text-muted">سررسید {cheque.dueAt ? persianDate(cheque.dueAt) : '—'}{cheque.status === 'deposited' ? ' · نزد بانک' : ''}{cheque.serial ? ` · سریال ${cheque.serial}` : ''}</span>
          </span>
          <b className="numbers shrink-0 text-sm">{formatAmount(cheque.amount)}</b>
        </button>)}
      </div>

      {selected && needsAccount && <label className="mt-3 block text-xs font-bold text-muted">{draft.action === 'deposit' ? 'به کدام حساب بانکی سپرده شد؟' : selected.direction === 'payable' ? 'از کدام حساب پاس شد؟' : 'به کدام حساب وصول شد؟'}
        <select value={chosenAccount} onChange={(event) => setAccountId(event.target.value)} className="tap mt-1 w-full rounded-lg border border-line bg-surface px-3 text-sm">
          <option value="">انتخاب حساب</option>
          {banks.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
        </select>
      </label>}
      {selected && draft.action === 'endorse' && <label className="mt-3 block text-xs font-bold text-muted">به چه کسی واگذار شد؟
        <input value={endorsee} onChange={(event) => setEndorsee(event.target.value)} className="tap mt-1 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink" />
      </label>}

      <div className="mt-5 grid grid-cols-[2fr_1fr] gap-2">
        <button disabled={busy || !selected || (needsAccount && !chosenAccount) || (draft.action === 'endorse' && !endorsee.trim())} onClick={submit}
          className="tap rounded-lg bg-accent font-extrabold text-on-fill disabled:opacity-40 hover:bg-accent/90 active:bg-accent/80">{busy ? 'در حال ثبت…' : 'ثبت کن'}</button>
        <button disabled={busy} onClick={close} className="tap rounded-lg border border-line bg-surface font-bold hover:bg-paper hover:text-ink">لغو</button>
      </div>
    </section>
  </div>;
}
