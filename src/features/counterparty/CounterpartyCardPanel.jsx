import { ArrowRight, TriangleAlert, Wallet } from 'lucide-react';
import { JournalEntrySheet } from '../accounting/JournalEntrySheet.jsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../lib/api.js';
import { PARTY_TYPES, partyType, partyTypePayload } from './partyTypes.js';
import { formatAmount, toPersianDigits, unitLabel } from '../../lib/format.js';
import { ListCount, ListEmpty, MoreRows, ShowMore, useListView, useRowWindow } from '../../components/LongList.jsx';
import { FacetSearch } from '../../components/FacetSearch.jsx';
import { useListReturn, useStickyState } from '../../lib/stickyState.js';

/**
 * تاریخ کوتاه، بدون نام روز هفته.
 *
 * «دوشنبه ۱۴ اردیبهشت» روی موبایل آن‌قدر پهن است که شمارهٔ سند — تنها چیزی
 * که ردیف را قابل شناسایی می‌کند — بریده می‌شود. در یک کارت حساب، روز هفته
 * هیچ کاری نمی‌کند.
 */
const shortDateFormat = new Intl.DateTimeFormat('fa-IR', { day: 'numeric', month: 'short', timeZone: 'Asia/Tehran' });
const shortDate = (iso) => { const parsed = new Date(iso); return Number.isNaN(parsed.getTime()) ? '—' : shortDateFormat.format(parsed); };

/**
 * کارت حساب طرف حساب.
 *
 * چیزی که حسابدار از یک کارت می‌خواهد سه‌تاست و هر سه باید بدون اسکرول دیده
 * شوند: این شخص الان چقدر بدهکار یا بستانکار است، این عدد از کجا آمده، و هر
 * ردیف مانده را به کجا رساند. ستون مانده همان چیزی است که کارت را از یک
 * فهرست ساده جدا می‌کند.
 *
 * مانده مثبت یعنی او به ما بدهکار است، منفی یعنی ما به او. رنگ از همین
 * می‌آید نه از نوع ردیف: کارت دربارهٔ یک رابطه است، نه دربارهٔ تک‌تک سندها.
 */

const KIND_LABELS = { person: 'شخص', customer: 'مشتری', vendor: 'تأمین‌کننده' };
// پرسنل و شریک نقش‌اند روی «شخص» (shared/partyRole.js)؛ نقش بر نوع مقدم است.
const ROLE_LABELS = { employee: 'پرسنل', partner: 'شریک' };
const contactLabel = (contact) => ROLE_LABELS[contact.role] || KIND_LABELS[contact.kind] || 'شخص';


/** صفر واقعاً «تسویه» است و باید جور دیگری دیده شود، نه یک عددِ بی‌رنگ. */
function balanceTone(balance) {
  if (!balance) return { label: 'تسویه', className: 'text-muted' };
  return balance > 0
    ? { label: 'بدهکار', className: 'text-income' }
    : { label: 'بستانکار', className: 'text-expense' };
}

/** در فهرست، مبلغ و جهتش کنار هم؛ واحد پول آنجا جا نمی‌گیرد و لازم هم نیست. */
function BalanceBadge({ balance }) {
  const tone = balanceTone(balance);
  return (
    <span className="flex shrink-0 items-baseline gap-1">
      <span className={`numbers text-sm font-extrabold ${tone.className}`}>{formatAmount(Math.abs(balance))}</span>
      <span className={`text-xs font-extrabold ${tone.className}`}>{tone.label}</span>
    </span>
  );
}

function Stat({ label, value, tone = '' }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2.5">
      <p className="text-xs text-muted">{label}</p>
      <p className={`numbers mt-1 text-sm font-extrabold ${tone}`}>{formatAmount(value)}</p>
    </div>
  );
}

/**
 * یک ردیف گردش.
 *
 * نام حساب عمداً فقط وقتی نشان داده می‌شود که کارت بیش از یک حساب داشته
 * باشد — مثلاً هم دریافتنی و هم چک. وقتی همه از یک حساب‌اند، تکرارِ «حساب
 * دریافتنی — فلانی» زیر هر ردیف فقط نویز است؛ کل کارت مالِ همان شخص است.
 *
 * روی موبایل ستون جدا جا نمی‌شود، پس جهت با علامت گفته می‌شود: مثبت یعنی
 * بدهکار شد، منفی یعنی بستانکار. بدون علامت، دو عددِ بی‌برچسب کنار هم
 * می‌نشستند و خواندنشان حدس می‌خواست.
 */
function StatementRow({ line, showAccount, open }) {
  const tone = balanceTone(line.balance);
  // هر ردیف به سند خودش ارجاع می‌دهد.
  return (
    <article role="button" tabIndex={0} onClick={() => open(line)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(line); } }}
      title={line.entryId ? 'نمایش سند حسابداری' : 'این ردیف هنوز سند قطعی ندارد'}
      className="-mx-2 cursor-pointer rounded-lg px-2 py-3 hover:bg-accent/5 focus:bg-accent/5 focus:outline-none sm:grid sm:grid-cols-[74px_1fr_118px_118px_150px] sm:items-baseline sm:gap-x-3">
      <div className="flex items-baseline justify-between gap-3 sm:contents">
        <time className="numbers shrink-0 text-xs text-muted">{shortDate(line.occurredAt)}</time>
        <div className="min-w-0 flex-1 sm:order-none">
          <p className="truncate text-[13px] font-bold">{line.title || 'بدون شرح'}</p>
          {showAccount && <p className="truncate text-xs text-muted">{line.accountName}</p>}
        </div>
        <span className={`numbers shrink-0 text-[13px] font-extrabold sm:hidden ${line.debit ? 'text-income' : 'text-expense'}`}>
          {line.debit ? `+ ${formatAmount(line.debit)}` : `− ${formatAmount(line.credit)}`}
        </span>
      </div>

      <p className="numbers hidden text-right text-[13px] font-bold text-income sm:block">
        {line.debit ? formatAmount(line.debit) : <span className="text-line">—</span>}
      </p>
      <p className="numbers hidden text-right text-[13px] font-bold text-expense sm:block">
        {line.credit ? formatAmount(line.credit) : <span className="text-line">—</span>}
      </p>
      <p className={`numbers mt-1 text-[12px] font-extrabold sm:mt-0 sm:text-right ${tone.className}`}>
        <span className="ml-1 text-xs font-normal text-muted sm:hidden">مانده</span>
        {formatAmount(Math.abs(line.balance))}
        <span className="mr-1 text-xs font-bold"> {tone.label}</span>
      </p>
    </article>
  );
}

/**
 * وقتی فهرست یک عدد می‌گوید و کارت عدد دیگری، کاربر به هیچ‌کدام اعتماد
 * نمی‌کند.
 *
 * کارت از دفتر کل می‌خواند و فهرست از جدول تعهد و فاکتور. سندی که طرف
 * حسابش موقع ثبت وصل نبوده، در دفتر کل حسابی به نام خودش می‌سازد که به این
 * شخص نمی‌چسبد — آن‌وقت فهرست مبلغ را می‌دید و کارت «تسویه» می‌گفت.
 *
 * حالا کارت همان اختلاف را می‌گوید و دلیلش را هم. پنهان‌کردنش بدترین کار
 * ممکن بود: عددِ غلطِ مطمئن، از عددِ نبودن هم بدتر است.
 */
function UnexplainedNotice({ reconciliation }) {
  const gap = Math.abs(reconciliation.unexplained);
  const tone = balanceTone(reconciliation.unexplained);
  return (
    <section className="mt-4 rounded-2xl border border-accent/40 bg-warn-bg p-4">
      <p className="flex items-center gap-2 text-[12px] font-extrabold text-accent">
        <TriangleAlert size={16} /> این کارت کامل نیست
      </p>
      <p className="mt-2 text-[13px] leading-7">
        {toPersianDigits(reconciliation.openCount)} سند باز به مبلغ{' '}
        <b className={`numbers ${tone.className}`}>{formatAmount(gap)}</b> {unitLabel()} {tone.label} برای این طرف حساب ثبت
        شده که در دفتر کل به حساب او نچسبیده، پس در گردش پایین دیده نمی‌شود.
      </p>
      <p className="mt-2 text-xs leading-6 text-muted">
        معمولاً یعنی آن سند وقتی ثبت شده که طرف حسابش انتخاب نشده بود. با باز کردن همان سند در «طلب و بدهی» یا
        «فاکتور» و انتخاب این شخص، گردشش به همین کارت می‌آید.
      </p>
    </section>
  );
}

/** نوع در فهرست همان است که کنار سطر انتخاب می‌شود («سایر»)، نه برچسب خام («شخص»). */
const typeLabel = (contact) => Object.fromEntries(PARTY_TYPES)[partyType(contact)];
const contactKeys = (contact) => [contact.name, contact.phone];
const CONTACT_FILTERS = {
  receivable: (contact) => Number(contact.balance) > 0,
  payable: (contact) => Number(contact.balance) < 0,
  open: (contact) => Number(contact.openCount) > 0,
};

function ContactList({ contacts, onOpen, onSetType = null }) {
  const [query, setQuery] = useStickyState('people.query', '');
  const [listFilter, setListFilter] = useStickyState('people.balance', '');
  const [type, setType] = useStickyState('people.type', '');
  // نوع اول جدا می‌کند (مشتری، تأمین‌کننده، پرسنل…) و فیلتر مانده درون همان نوع کار می‌کند.
  const typeCounts = useMemo(() => contacts.reduce((counts, contact) => ({ ...counts, [partyType(contact)]: (counts[partyType(contact)] || 0) + 1 }), {}), [contacts]);
  const ofType = useMemo(() => (type ? contacts.filter((contact) => partyType(contact) === type) : contacts), [contacts, type]);
  const view = useListView(ofType, { query, keys: contactKeys, filter: CONTACT_FILTERS[listFilter] || null, persist: 'people' });
  const counts = useMemo(() => Object.fromEntries(Object.entries(CONTACT_FILTERS).map(([key, test]) => [key, ofType.filter(test).length])), [ofType]);
  const types = PARTY_TYPES.filter(([id]) => typeCounts[id]);

  // نوع و مانده هر دو داخل جعبهٔ جست‌وجو هستند (الگوی Odoo)، نه دو ردیف تراشه بالای فهرست.
  // گروه «نوع طرف حساب» فقط نوع‌هایی را می‌آورد که عضو دارند؛ شمار مانده‌ها از همان نوع است.
  const facetGroups = [
    ...(types.length > 1 ? [{ id: 'type', label: 'نوع طرف حساب', value: type, options: [['', 'همه', contacts.length], ...types.map(([id, label]) => [id, label, typeCounts[id]])] }] : []),
    ...(contacts.length > 0 ? [{ id: 'balance', label: 'مانده', value: listFilter, options: [['', 'همه'], ['receivable', 'بدهکار به ما', counts.receivable], ['payable', 'طلبکار از ما', counts.payable], ['open', 'سند باز', counts.open]] }] : []),
  ];
  const selectFacet = (group, value) => (group === 'type' ? setType(value) : setListFilter(value));

  return (
    <section className="mt-5">
      <FacetSearch query={query} onQuery={setQuery} groups={facetGroups} onSelect={selectFacet} placeholder="جست‌وجوی نام یا شماره" />
      <ListCount view={view} noun="طرف حساب" />

      {view.shown.length === 0 ? (
        <ListEmpty view={view} query={query} onClear={() => { setQuery(''); setListFilter(''); setType(''); }}
          empty="هنوز طرف حسابی ثبت نشده است. با اولین فاکتور یا طلب، خودش ساخته می‌شود." />
      ) : (
        <div className="mt-2 overflow-hidden rounded-lg border border-line bg-surface">
          <table className="people-table w-full text-right text-[13px]">
            <caption className="sr-only">طرف حساب‌ها</caption>
            <thead><tr>
              <th className="w-[38%] px-3">نام</th>
              <th className="hidden w-36 px-3 sm:table-cell">نوع</th>
              <th className="hidden px-3 md:table-cell">تلفن</th>
              <th className="hidden px-3 text-left sm:table-cell">سند باز</th>
              <th className="px-3 text-left">مانده ({unitLabel()})</th>
            </tr></thead>
            <tbody>
              {view.shown.map((contact) => {
                const balance = Number(contact.balance || 0);
                return <tr key={contact.id} className="cursor-pointer" onClick={(event) => { if (!event.target.closest('select, button')) onOpen(contact); }}>
                  <td className="max-w-0 px-3">
                    <button type="button" onClick={() => onOpen(contact)} className="block w-full truncate text-right font-semibold hover:underline">{contact.name}</button>
                    <span className="block truncate text-[12px] text-muted sm:hidden">{typeLabel(contact)}</span>
                  </td>
                  {/* نوع از همین ردیف، بی باز کردن کارت: برای مرتب کردن صدها «سایر» پس از ورود بکاپ. */}
                  <td className="hidden whitespace-nowrap px-3 text-muted sm:table-cell">{onSetType
                    ? <select value={partyType(contact)} onChange={(event) => onSetType(contact, event.target.value)}
                      aria-label={`نوع ${contact.name}`} className="people-type h-7 w-full rounded border border-transparent bg-transparent px-1 text-[13px] text-muted">
                      {PARTY_TYPES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                    </select>
                    : typeLabel(contact)}</td>
                  <td className="numbers hidden whitespace-nowrap px-3 text-muted md:table-cell">{contact.phone ? toPersianDigits(contact.phone) : '—'}</td>
                  <td className="numbers hidden whitespace-nowrap px-3 text-left text-muted sm:table-cell">{contact.openCount ? toPersianDigits(contact.openCount) : '—'}</td>
                  {/* بدهکار و بستانکار خنثی (تصمیم گام ۴): عدد سیاه، جهت با واژهٔ کوچک کنارش. */}
                  <td className="numbers whitespace-nowrap px-3 text-left">{balance ? <>{formatAmount(Math.abs(balance))} <span className="text-[12px] text-muted">{balance > 0 ? 'بد' : 'بس'}</span></> : <span className="text-muted">تسویه</span>}</td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
      )}
      <ShowMore view={view} />
    </section>
  );
}

const NO_LINES = [];

function Card({ contact, onBack, notify, canEdit = false, onTypeChange = null }) {
  const [savingType, setSavingType] = useState(false);
  const [card, setCard] = useState(null);
  // گردشِ زمانی با ماندهٔ جاری: تازه‌ترین ۵۰ ردیف، قدیمی‌ترها با دکمه.
  const rows = useRowWindow(card?.lines || NO_LINES, { fromEnd: true });
  const [openLine, setOpenLine] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try { setCard(await api.contactCard(contact.id)); }
    catch (error) { notify(error.message); setCard(null); }
    finally { setLoading(false); }
  }, [contact.id, notify]);

  useEffect(() => { load(); }, [load]);

  const tone = balanceTone(card?.totals?.balance || 0);
  // چند حساب یعنی کارت هم دریافتنی دارد و هم چک؛ آن‌وقت نام حساب معنا دارد.
  const manyAccounts = new Set((card?.lines || []).map((line) => line.accountName)).size > 1;
  // اختلاف بین سندهای باز و آنچه دفتر کل نشان می‌دهد.
  const gap = card?.reconciliation?.unexplained || 0;

  return (
    <section className="mt-5">
      <button onClick={onBack} className="tap -mr-2 flex items-center gap-1 text-sm font-bold text-muted">
        <ArrowRight size={18} /> همهٔ طرف حساب‌ها
      </button>

      <header className="mt-3 rounded-2xl border border-line bg-surface p-4">
        {canEdit && onTypeChange
          ? <label className="flex items-center gap-2 text-xs font-bold text-muted">نوع
              <select value={partyType(contact)} disabled={savingType} aria-label="نوع طرف حساب"
                onChange={async (event) => { setSavingType(true); try { await onTypeChange(event.target.value); } finally { setSavingType(false); } }}
                className="h-8 rounded-lg border border-line bg-paper px-2 text-xs font-bold text-ink">
                {PARTY_TYPES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
          : <p className="text-xs font-bold text-muted">{contactLabel(contact)}</p>}
        <h2 className="mt-1 text-xl font-extrabold">{contact.name}</h2>
        {contact.phone && <p className="numbers mt-1 text-[12px] text-muted">{toPersianDigits(contact.phone)}</p>}
        <div className="mt-4 border-t border-line pt-3">
          <p className="text-xs text-muted">مانده حساب</p>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className={`numbers text-[28px] font-extrabold leading-none ${tone.className}`}>{formatAmount(Math.abs(card?.totals?.balance || 0))}</span>
            <small className="text-[13px] text-muted">{unitLabel()}</small>
            <span className={`rounded-full border px-2 py-0.5 text-xs font-extrabold ${tone.className} ${card?.totals?.balance ? 'border-current' : 'border-line'}`}>{tone.label}</span>
          </p>
          <p className="mt-1 text-xs leading-6 text-muted">
            {!card?.totals?.balance ? 'حساب این طرف تسویه است.'
              : tone.label === 'بدهکار' ? 'این مبلغ را از او طلب داریم.' : 'این مبلغ را به او بدهکاریم.'}
          </p>
          {/* مانده به تفکیک: حساب تجاری، جاری شریک، و پیش‌دریافت/پیش‌پرداخت/وام/ودیعه/مساعده. */}
          {(() => {
            const groups = card?.totals?.byGroup;
            if (!groups) return null;
            const shown = [['trade', 'طلب و بدهی تجاری'], ['partner', 'جاری شریک'], ['other', 'پیش‌دریافت، پیش‌پرداخت، وام و مساعده']]
              .filter(([key]) => groups[key]);
            if (shown.length < 2 && !groups.partner && !groups.other) return null;
            return <ul className="mt-2 space-y-1 text-[12px]">
              {shown.map(([key, label]) => <li key={key} className="flex items-center justify-between gap-3">
                <span className="text-muted">{label}</span>
                <span className="numbers font-bold">{formatAmount(Math.abs(groups[key]))} <small className="text-muted">{groups[key] > 0 ? 'بدهکار' : 'بستانکار'}</small></span>
              </li>)}
            </ul>;
          })()}
        </div>
      </header>

      {loading ? (
        <div className="mt-6 grid place-items-center py-10" role="status" aria-label="در حال باز شدن کارت">
          <span className="h-7 w-7 animate-spin rounded-full border-2 border-line border-t-accent" />
        </div>
      ) : !card?.lines?.length ? (
        gap ? <UnexplainedNotice reconciliation={card.reconciliation} /> : (
          <p className="mt-6 rounded-xl border border-dashed border-line px-4 py-8 text-center text-[13px] leading-7 text-muted">
            هنوز گردشی برای این طرف حساب در دفتر ثبت نشده است.
            <br />
            با اولین فاکتور، تسویه یا چک، همین‌جا دیده می‌شود.
          </p>
        )
      ) : (
        <>
          {gap ? <UnexplainedNotice reconciliation={card.reconciliation} /> : null}
          <div className="mt-4 grid grid-cols-3 gap-2">
            <Stat label="افتتاحیه" value={Math.abs(card.opening)} />
            <Stat label="گردش بدهکار" value={card.totals.debit} tone="text-income" />
            <Stat label="گردش بستانکار" value={card.totals.credit} tone="text-expense" />
          </div>

          <div className="mt-5 flex items-baseline justify-between">
            <h3 className="text-sm font-extrabold">گردش حساب</h3>
            <p className="text-xs text-muted">
              {toPersianDigits(card.lines.length)} ردیف از {toPersianDigits(card.totals.documents)} سند
            </p>
          </div>

          <div className="mt-2 hidden grid-cols-[74px_1fr_118px_118px_150px] gap-x-3 border-b border-line pb-2 text-xs font-bold text-muted sm:grid">
            <span>تاریخ</span><span>شرح</span>
            <span className="text-right">بدهکار</span><span className="text-right">بستانکار</span><span className="text-right">مانده</span>
          </div>
          <div className="divide-y divide-line border-b border-line sm:border-t-0">
            <MoreRows window={rows} />
            {rows.shown.map((line) => <StatementRow key={line.id} line={line} showAccount={manyAccounts} open={setOpenLine} />)}
          </div>
        </>
      )}
      {openLine && <JournalEntrySheet line={openLine} close={() => setOpenLine(null)} />}
    </section>
  );
}

export function CounterpartyCardPanel({ contacts = [], notify, canEdit = false, refresh = null }) {
  const [selected, setSelected] = useState(null);
  const listReturn = useListReturn(setSelected);
  // تغییرهای نوعِ همین نشست، تا فهرست بی‌انتظارِ بارگذاری دوبارهٔ کل دفتر درست دیده شود.
  const [changed, setChanged] = useState({});
  const merged = useMemo(() => contacts.map((contact) => (changed[contact.id] ? { ...contact, ...changed[contact.id] } : contact)), [contacts, changed]);
  const refreshLater = useRef(0);
  const setRowType = async (contact, type) => {
    const payload = partyTypePayload(type);
    setChanged((current) => ({ ...current, [contact.id]: payload }));
    try {
      await api.saveContact({ id: contact.id, name: contact.name, ...payload });
      // چند تغییر پشت سر هم یک بار دفتر را تازه می‌کند.
      window.clearTimeout(refreshLater.current);
      refreshLater.current = window.setTimeout(() => refresh?.(), 1500);
    } catch (error) {
      setChanged((current) => { const next = { ...current }; delete next[contact.id]; return next; });
      notify(error.message);
    }
  };
  const changeType = async (type) => {
    try {
      const { item } = await api.saveContact({ id: selected.id, name: selected.name, ...partyTypePayload(type) });
      setSelected((current) => ({ ...current, ...(item || partyTypePayload(type)) }));
      notify('نوع طرف حساب عوض شد.');
      await refresh?.();
    } catch (error) { notify(error.message); }
  };

  if (!contacts.length && !selected) {
    return (
      <section className="mt-8 grid place-items-center rounded-2xl border border-dashed border-line px-4 py-12 text-center">
        <Wallet className="text-line" size={32} />
        <p className="mt-3 text-sm font-extrabold">هنوز طرف حسابی نداری</p>
        <p className="mt-1 max-w-[280px] text-[12px] leading-7 text-muted">
          هر شخص یا شرکتی که با او فاکتور، طلب یا چک داشته باشی، اینجا کارت خودش را می‌گیرد.
        </p>
      </section>
    );
  }

  return selected
    ? <Card contact={selected} onBack={listReturn.back} notify={notify} canEdit={canEdit} onTypeChange={changeType} />
    : <ContactList contacts={merged} onOpen={listReturn.open} onSetType={canEdit ? setRowType : null} />;
}

export default CounterpartyCardPanel;
