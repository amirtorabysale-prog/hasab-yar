// تولید: ثبت تولید تازه (مواد به میانگین موزون بیرون، محصول با همان ارزش درون)، تاریخچهٔ
// تولیدهای حساب‌یار، و فرمول و تاریخچهٔ تولیدِ بکاپ پارسیان که فقط خواندنی است.
//
// بازطراحی ۲۲ آبان ۱۴۰۵ (کاربر: «بخش تولید خیلی بهم ریخته و طولانیه بدون فیلتر و دسترسی پذیری
// مشخصی»): چهار بخش که زیر هم یک ستون بلند می‌ساختند حالا چهار زبانه با شمارند. هر فهرست جدول است با
// جست‌وجو و فیلتر داخل جعبه (FacetSearch). تاریخچهٔ پارسیان دیگر بی‌صدا در ۴۰ ردیف بریده نمی‌شود و
// ۵۰ تا ۵۰ تا باز می‌شود. زبانه، جست‌وجو و فیلترها با رفتن و برگشتن می‌مانند (useStickyState).

import { ChevronLeft, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../lib/api.js';
import { PersianDateInput } from '../../components/common.jsx';
import { formatAmount, persianDate, toPersianDigits, unitLabel } from '../../lib/format.js';
import { ListCount, ListEmpty, SearchPicker, ShowMore, productOptions, useListView } from '../../components/LongList.jsx';
import { FacetSearch } from '../../components/FacetSearch.jsx';
import { useStickyState } from '../../lib/stickyState.js';

const quantityText = (value) => toPersianDigits(Math.round(Number(value) * 1000) / 1000);
const runKeys = (run) => [run.productName, run.note, ...(run.components || []).map((item) => item.name), run.documentNumber];
const formulaKeys = (formula) => [formula.productName, formula.productCode, ...(formula.components || []).map((item) => item.name)];
const parsianKeys = (run) => [run.number, run.jalaliDate, ...(run.outputs || []).map((line) => line.title)];
const FORMULA_FILTERS = { priced: (formula) => Boolean(formula.priced), unpriced: (formula) => !formula.priced };
const PARSIAN_FILTERS = { gap: (run) => Boolean(run.consumption && run.gap), missing: (run) => !run.consumption, clean: (run) => Boolean(run.consumption && !run.gap) };

export function ProductionPanel({ products = [], notify, onChange }) {
  const [data, setData] = useState({ runs: [], parsian: { formulas: [], runs: [], totals: {} } });
  const [tab, setTab] = useStickyState('production.tab', 'record');
  const tracked = useMemo(() => products.filter((product) => product.trackInventory !== 0), [products]);
  const load = useCallback(() => api.production().then(setData).catch((error) => notify(error.message)), [notify]);
  useEffect(() => { load(); }, [load]);
  const parsian = data.parsian || { formulas: [], runs: [], totals: {} };
  const tabs = [
    ['record', 'ثبت تولید', null],
    ['runs', 'تولیدهای ثبت‌شده', data.runs.length],
    ...(parsian.formulas.length ? [['formulas', 'فرمول‌های پارسیان', parsian.formulas.length]] : []),
    ...(parsian.runs.length ? [['parsian', 'تاریخچهٔ پارسیان', parsian.runs.length]] : []),
  ];
  // زبانه‌ای که دیگر داده ندارد (مثلاً دفتر دیگر بی‌بکاپ پارسیان) به ثبت تولید برمی‌گردد.
  const active = tabs.some(([id]) => id === tab) ? tab : 'record';

  return <div>
    <div role="tablist" aria-label="بخش‌های تولید" className="queue-stages">
      {tabs.map(([id, label, count]) => <button key={id} type="button" role="tab" id={`production-tab-${id}`} aria-controls={`production-panel-${id}`} aria-selected={active === id} aria-pressed={active === id} onClick={() => setTab(id)}>
        {label}{count != null && <span className="numbers">{toPersianDigits(count)}</span>}
      </button>)}
    </div>
    <div role="tabpanel" id={`production-panel-${active}`} aria-labelledby={`production-tab-${active}`} className="mt-4">
      {active === 'record' && <RecordProduction tracked={tracked} notify={notify} onSaved={async () => { await load(); await onChange?.(); }} />}
      {active === 'runs' && <ProductionRuns runs={data.runs} />}
      {active === 'formulas' && <ParsianFormulas formulas={parsian.formulas} />}
      {active === 'parsian' && <ParsianRuns runs={parsian.runs} totals={parsian.totals || {}} />}
    </div>
  </div>;
}

/** فرم ثبت: محصول و تعداد و تاریخ در یک ردیف؛ اجزای مصرفی یک جدول با موجودی هر جزء کنارش. */
function RecordProduction({ tracked, notify, onSaved }) {
  const [draft, setDraft] = useState({ productId: '', quantity: '', occurredAt: '', note: '' });
  const [components, setComponents] = useState([]);
  const [planNote, setPlanNote] = useState('');
  const [busy, setBusy] = useState(false);
  const options = useMemo(() => productOptions(tracked), [tracked]);

  // اجزای پیشنهادی از فرمول؛ هر بار که محصول یا تعداد عوض شود.
  useEffect(() => {
    if (!draft.productId) { setComponents([]); setPlanNote(''); return undefined; }
    let alive = true;
    api.productionPlan(draft.productId, Number(draft.quantity) || 1).then((plan) => {
      if (!alive) return;
      setComponents(plan.components.filter((item) => item.productId).map((item) => ({ productId: item.productId, quantity: String(item.quantity), stock: item.stock, unit: item.unit })));
      const missing = plan.components.filter((item) => !item.productId).length;
      setPlanNote(plan.fromFormula
        ? `اجزا از فرمول تولید پارسیان پیشنهاد شد${missing ? `؛ ${toPersianDigits(missing)} جزء فرمول در انبار نیست` : ''}. اگر مصرف واقعی فرق داشت، مقدار را عوض کن.`
        : 'این کالا فرمول تولید ندارد؛ مواد مصرف‌شده را اضافه کن.');
    }).catch((error) => notify(error.message));
    return () => { alive = false; };
  }, [draft.productId, draft.quantity, notify]);

  const submit = async (event) => {
    event.preventDefault();
    if (!draft.productId) { notify('محصولِ تولیدشده را انتخاب کن.'); return; }
    setBusy(true);
    try {
      const { item } = await api.recordProduction({
        productId: draft.productId, quantity: Number(draft.quantity), occurredAt: draft.occurredAt || undefined, note: draft.note,
        components: components.map((row) => ({ productId: row.productId, quantity: Number(row.quantity) })),
      });
      notify(`تولید ثبت شد: بهای هر واحد ${formatAmount(item.unitCost)} ${unitLabel()}، سند ${toPersianDigits(item.documentNumber ?? '')}.`);
      setDraft({ productId: '', quantity: '', occurredAt: '', note: '' });
      await onSaved();
    } catch (error) { notify(error.message); }
    setBusy(false);
  };
  const updateRow = (index, patch) => setComponents(components.map((row, at) => (at === index ? { ...row, ...patch } : row)));
  const shortCount = components.filter((row) => Number(row.quantity) > Number(row.stock ?? Infinity)).length;
  const ready = draft.productId && Number(draft.quantity) > 0 && components.some((row) => Number(row.quantity) > 0);
  const field = 'tap mt-1 block w-full rounded-lg border border-line bg-surface px-3 text-[13px] text-ink';

  return <form onSubmit={submit} className="space-y-3">
    <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_8rem_minmax(0,1fr)] lg:grid-cols-[minmax(0,2fr)_8rem_10rem_minmax(0,1.5fr)]">
      <div className="text-[12px] text-muted"><span id="production-product-label">محصول تولیدشده</span>
        <SearchPicker className="mt-1" value={draft.productId} onChange={(productId) => setDraft({ ...draft, productId })} options={options} placeholder="نام یا کد کالا" ariaLabel="محصول تولیدشده" /></div>
      <label className="text-[12px] text-muted">تعداد تولید
        <input required inputMode="decimal" value={draft.quantity} onChange={(event) => setDraft({ ...draft, quantity: event.target.value.replace(/[^\d.]/g, '') })} className={`${field} numbers`} /></label>
      <label className="text-[12px] text-muted">تاریخ
        <PersianDateInput direction="past" aria-label="تاریخ تولید" value={draft.occurredAt} onChange={(iso) => setDraft({ ...draft, occurredAt: iso })} /></label>
      <label className="text-[12px] text-muted sm:col-span-3 lg:col-span-1">شرح (اختیاری)
        <input value={draft.note} onChange={(event) => setDraft({ ...draft, note: event.target.value })} className={field} /></label>
    </div>

    {draft.productId && <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[13px] font-semibold">مواد مصرفی</h3>
        {planNote && <p className="text-[12px] text-muted">{planNote}</p>}
      </div>
      <div className="mt-2 overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="product-table w-full min-w-[520px] text-right text-[13px]">
          <caption className="sr-only">مواد مصرفی این تولید</caption>
          <thead><tr><th className="px-3">ماده</th><th className="w-32 px-3 text-left">مقدار مصرف</th><th className="w-36 px-3 text-left">موجودی انبار</th><th className="w-12 px-2"><span className="sr-only">حذف</span></th></tr></thead>
          <tbody>
            {components.map((row, index) => {
              const short = Number(row.quantity) > Number(row.stock ?? Infinity);
              const name = tracked.find((product) => product.id === row.productId)?.name || `ردیف ${index + 1}`;
              return <tr key={index}>
                <td className="px-2"><SearchPicker value={row.productId} onChange={(productId) => {
                  const chosen = tracked.find((product) => product.id === productId);
                  updateRow(index, { productId, stock: chosen?.stock, unit: chosen?.unit });
                }} options={options.filter((option) => option.value !== draft.productId)} placeholder="نام یا کد ماده" ariaLabel={`مادهٔ مصرفی ردیف ${index + 1}`} /></td>
                <td className="px-2"><input inputMode="decimal" value={row.quantity} onChange={(event) => updateRow(index, { quantity: event.target.value.replace(/[^\d.]/g, '') })}
                  aria-label={`مقدار مصرف ${name}`} aria-invalid={short || undefined} className="tap numbers w-full rounded-lg border border-line bg-surface px-2 text-left text-[13px]" /></td>
                <td className={`numbers whitespace-nowrap px-3 text-left ${short ? 'font-semibold text-expense' : 'text-muted'}`}>{quantityText(row.stock ?? 0)} {row.unit}{short && <span className="ms-1 text-[12px]">کم است</span>}</td>
                <td className="px-2 text-center"><button type="button" onClick={() => setComponents(components.filter((_, at) => at !== index))} aria-label={`حذف ${name}`} className="journal-remove"><X size={14} aria-hidden="true" /></button></td>
              </tr>;
            })}
            {!components.length && <tr><td colSpan={4} className="px-3 py-3 text-[13px] text-muted">هنوز ماده‌ای اضافه نشده است.</td></tr>}
          </tbody>
        </table>
      </div>
      <button type="button" onClick={() => {
        const first = tracked.find((product) => product.id !== draft.productId);
        if (first) setComponents([...components, { productId: first.id, quantity: '', stock: first.stock, unit: first.unit }]);
      }} className="tap mt-2 rounded-lg border border-line px-3 text-[13px] font-semibold hover:text-ink">افزودن ماده</button>
    </div>}

    <div className="flex flex-wrap items-center gap-3 border-t border-line pt-3">
      <button disabled={busy || !ready} className="tap rounded-lg bg-accent px-5 text-[13px] font-semibold text-on-fill disabled:opacity-45 hover:bg-accent/90">{busy ? 'در حال ثبت…' : 'ثبت تولید'}</button>
      {shortCount > 0 && <p role="status" className="text-[13px] text-expense"><span className="numbers">{toPersianDigits(shortCount)}</span> ماده بیش از موجودی انبار مصرف شده است.</p>}
    </div>
    <p className="text-[12px] leading-6 text-muted">مواد به بهای میانگین موزون از انبار کم می‌شوند و محصول با همان ارزش وارد می‌شود. پول جابه‌جا نمی‌شود؛ دستمزد و سربار را اگر باید جذب شوند، حسابدار جدا ثبت می‌کند.</p>
  </form>;
}

/** تولیدهای حساب‌یار: جدول با جست‌وجو در محصول، مواد و شمارهٔ سند. */
function ProductionRuns({ runs }) {
  const [query, setQuery] = useStickyState('production.runs.query', '');
  const view = useListView(runs, { query, keys: runKeys, persist: 'production.runs' });
  if (!runs.length) return <p className="py-6 text-sm text-muted">هنوز تولیدی در حساب‌یار ثبت نشده است.</p>;
  return <div>
    <FacetSearch query={query} onQuery={setQuery} groups={[]} onSelect={() => {}} placeholder="جست‌وجوی محصول، ماده یا شمارهٔ سند" />
    <ListCount view={view} noun="تولید" />
    {view.shown.length ? <div className="mt-2 overflow-hidden rounded-lg border border-line bg-surface">
      <table className="product-table w-full text-right text-[13px]">
        <caption className="sr-only">تولیدهای ثبت‌شده</caption>
        <thead><tr><th className="hidden w-28 px-3 sm:table-cell">تاریخ</th><th className="px-3">محصول</th><th className="hidden px-3 md:table-cell">مواد مصرفی</th><th className="hidden w-20 px-3 sm:table-cell">سند</th><th className="w-32 px-3 text-left">ارزش ({unitLabel()})</th></tr></thead>
        <tbody>{view.shown.map((run) => {
          const used = run.components.map((item) => `${item.name} ${quantityText(item.quantity)} ${item.unit}`).join('، ');
          return <tr key={run.id}>
            <td className="numbers hidden whitespace-nowrap px-3 text-muted sm:table-cell">{persianDate(run.occurredAt)}</td>
            <td className="max-w-0 px-3"><span className="block truncate font-semibold">{quantityText(run.quantity)} {run.unit} {run.productName}</span><span className="block truncate text-[12px] text-muted md:hidden">{used}</span></td>
            <td className="hidden max-w-0 px-3 text-muted md:table-cell"><span className="block truncate" title={used}>{used}</span></td>
            <td className="numbers hidden px-3 text-muted sm:table-cell">{run.documentNumber ? toPersianDigits(run.documentNumber) : '—'}</td>
            <td className="numbers whitespace-nowrap px-3 text-left">{formatAmount(run.value)}</td>
          </tr>;
        })}</tbody>
      </table>
    </div> : <ListEmpty view={view} query={query} onClear={() => setQuery('')} />}
    <ShowMore view={view} />
  </div>;
}

/** فرمول‌های پارسیان: یک سطر برای هر محصول؛ اجزا با باز کردن همان سطر. */
function ParsianFormulas({ formulas }) {
  const [query, setQuery] = useStickyState('production.formulas.query', '');
  const [priced, setPriced] = useStickyState('production.formulas.priced', '');
  const [open, setOpen] = useState('');
  const view = useListView(formulas, { query, keys: formulaKeys, filter: FORMULA_FILTERS[priced] || null, persist: 'production.formulas' });
  const counts = useMemo(() => ({ priced: formulas.filter(FORMULA_FILTERS.priced).length, unpriced: formulas.filter(FORMULA_FILTERS.unpriced).length }), [formulas]);
  return <div>
    <FacetSearch query={query} onQuery={setQuery} placeholder="جست‌وجوی محصول یا ماده"
      groups={[{ id: 'priced', label: 'بهای فرمول', value: priced, options: [['', 'همه'], ['priced', 'بهادار', counts.priced], ['unpriced', 'بی‌بها', counts.unpriced]] }]}
      onSelect={(_, value) => setPriced(value)} />
    <ListCount view={view} noun="فرمول" />
    {view.shown.length ? <div className="mt-2 overflow-hidden rounded-lg border border-line bg-surface">
      <table className="queue-table w-full table-fixed text-right text-[13px]">
        <caption className="sr-only">فرمول‌های تولید پارسیان، فقط خواندنی</caption>
        <thead><tr><th className="px-3">محصول</th><th className="w-24 px-3 text-left">اجزا</th><th className="w-40 px-3 text-left">بهای هر واحد</th></tr></thead>
        <tbody>{view.shown.map((formula) => {
          const isOpen = open === formula.productCode;
          const id = `formula-${formula.productCode}`;
          return [
            <tr key={formula.productCode} className={`queue-row${isOpen ? ' is-open' : ''}`} onClick={(event) => { if (!event.target.closest('button')) setOpen(isOpen ? '' : formula.productCode); }}>
              <td className="queue-text"><button type="button" aria-expanded={isOpen} aria-controls={id} onClick={() => setOpen(isOpen ? '' : formula.productCode)} className="queue-open">
                <ChevronLeft size={14} aria-hidden="true" className="queue-chevron" /><span className="truncate font-semibold">{formula.productName}</span></button></td>
              <td className="numbers text-left text-muted">{toPersianDigits(formula.components.length)}</td>
              <td className="numbers text-left">{formula.priced ? formatAmount(Math.round(formula.unitCost)) : <span className="text-muted">—</span>}</td>
            </tr>,
            isOpen && <tr key={`${formula.productCode}-detail`} id={id} className="queue-detail"><td colSpan={3}>
              <table className="product-table rq-step mt-2 w-full text-right text-[13px]">
                <caption className="sr-only">اجزای {formula.productName} برای هر واحد</caption>
                <thead><tr><th className="px-3">ماده</th><th className="px-3 text-left">برای هر واحد</th></tr></thead>
                <tbody>{formula.components.map((item) => <tr key={item.code}><td className="px-3">{item.name}</td><td className="numbers px-3 text-left">{quantityText(item.perUnit)} <span className="text-muted">{item.unit}</span></td></tr>)}</tbody>
              </table>
            </td></tr>,
          ];
        })}</tbody>
      </table>
    </div> : <ListEmpty view={view} query={query} onClear={() => { setQuery(''); setPriced(''); }} />}
    <ShowMore view={view} />
  </div>;
}

/**
 * تاریخچهٔ تولید پارسیان، فقط خواندنی. ارزش تولید را خود پارسیان گذاشته؛ اگر با بهای مصرف همان تولید
 * نخواند، فاصله در ستون خودش قرمز است. پیش از این فقط ۴۰ تولید اول دیده می‌شد.
 */
function ParsianRuns({ runs, totals }) {
  const [query, setQuery] = useStickyState('production.parsian.query', '');
  const [state, setState] = useStickyState('production.parsian.state', '');
  const view = useListView(runs, { query, keys: parsianKeys, filter: PARSIAN_FILTERS[state] || null, persist: 'production.parsian' });
  const counts = useMemo(() => Object.fromEntries(Object.entries(PARSIAN_FILTERS).map(([key, test]) => [key, runs.filter(test).length])), [runs]);
  return <div>
    <p className="mb-2 text-[12px] text-muted">از بکاپ، فقط برای خواندن: <span className="numbers">{toPersianDigits(totals.production || 0)}</span> فاکتور تولید و <span className="numbers">{toPersianDigits(totals.consumption || 0)}</span> فاکتور مصرف.</p>
    <FacetSearch query={query} onQuery={setQuery} placeholder="جست‌وجوی شمارهٔ تولید، تاریخ یا محصول"
      groups={[{ id: 'state', label: 'وضعیت', value: state, options: [['', 'همه'], ['gap', 'فاصله با بهای مصرف', counts.gap], ['missing', 'بی‌فاکتور مصرف', counts.missing], ['clean', 'هم‌خوان', counts.clean]] }]}
      onSelect={(_, value) => setState(value)} />
    <ListCount view={view} noun="تولید" />
    {view.shown.length ? <div className="mt-2 overflow-hidden rounded-lg border border-line bg-surface">
      <table className="product-table w-full text-right text-[13px]">
        <caption className="sr-only">تاریخچهٔ تولید پارسیان</caption>
        <thead><tr>
          <th className="w-20 px-3">شماره</th><th className="hidden w-28 px-3 sm:table-cell">تاریخ</th><th className="px-3">محصول</th>
          <th className="hidden w-32 px-3 text-left md:table-cell">ارزش تولید</th><th className="hidden w-32 px-3 text-left md:table-cell">بهای مصرف</th><th className="w-32 px-3 text-left">فاصله</th>
        </tr></thead>
        <tbody>{view.shown.map((run) => {
          const outputs = run.outputs.map((line) => `${line.title} ${quantityText(line.quantity)} ${line.unit}`).join('، ');
          return <tr key={`${run.number}:${run.jalaliDate}`}>
            <td className="numbers px-3">{toPersianDigits(run.number)}</td>
            <td className="numbers hidden whitespace-nowrap px-3 text-muted sm:table-cell">{toPersianDigits(run.jalaliDate)}</td>
            <td className="max-w-0 px-3"><span className="block truncate" title={outputs}>{outputs}</span></td>
            <td className="numbers hidden whitespace-nowrap px-3 text-left md:table-cell">{formatAmount(run.outputValue)}</td>
            <td className="numbers hidden whitespace-nowrap px-3 text-left text-muted md:table-cell">{run.consumption ? formatAmount(run.inputValue) : '—'}</td>
            <td className="numbers whitespace-nowrap px-3 text-left">{!run.consumption ? <span className="text-[12px] text-expense">بی‌فاکتور مصرف</span> : run.gap ? <span className="font-semibold text-expense">{formatAmount(run.gap)}</span> : <span className="text-muted">—</span>}</td>
          </tr>;
        })}</tbody>
      </table>
    </div> : <ListEmpty view={view} query={query} onClear={() => { setQuery(''); setState(''); }} />}
    <ShowMore view={view} />
  </div>;
}
