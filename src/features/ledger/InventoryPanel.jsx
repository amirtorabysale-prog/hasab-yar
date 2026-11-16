// برگهٔ «موجودی»: تعریف کالا، فهرست کالاها و آخرین گردش‌ها.
//
// از src/features/ledger/LedgerPage.jsx جدا شد؛ بدنهٔ کامپوننت‌ها دست نخورده است.

import { Minus, Plus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, Layers, List } from 'lucide-react';
import { ListCount, ListEmpty, MoreRows, ShowMore, useListView, useRowWindow } from '../../components/LongList.jsx';
import { FacetSearch } from '../../components/FacetSearch.jsx';
import { groupProducts } from '../../../shared/productGroups.js';
import { api } from '../../lib/api.js';
import { formatAmount, toPersianDigits, unitLabel } from '../../lib/format.js';
import { ProductionPanel } from './ProductionPanel.jsx';
import { useStickyState } from '../../lib/stickyState.js';
import { askText } from '../../components/AppDialog.jsx';

const productKeys = (item) => [item.name, item.unit, item.groupName];
const STOCK_FILTERS = {
  low: (item) => Boolean(item.isLow),
  'in-stock': (item) => Number(item.stock) > 0,
  empty: (item) => Number(item.stock) <= 0,
};

/**
 * یک جدول برای کالاها، در هر دو نحوهٔ نمایش (پروژهٔ دیزاین، ۲۲ آبان ۱۴۰۵): نام، دسته، موجودی، میانگین
 * خرید، ارزش، فروش پیشنهادی و دکمه‌های افزایش و کاهش. پیش از این هر کالا یک کارت ۹۴ پیکسلی با آیکون
 * بود و ردیف کمبود زمینهٔ هلویی داشت؛ حالا کمبود یک واژهٔ کوچک قرمز کنار موجودی است.
 */
function ProductTable({ items, adjust, showGroup = true, caption = 'کالاها' }) {
  return <table className="product-table w-full text-right text-[13px]">
    <caption className="sr-only">{caption}</caption>
    <thead><tr>
      <th className="px-3">نام کالا</th>
      {showGroup && <th className="hidden px-3 md:table-cell">دسته</th>}
      <th className="px-3 text-left">موجودی</th>
      <th className="hidden px-3 text-left lg:table-cell">میانگین خرید</th>
      <th className="hidden px-3 text-left sm:table-cell">ارزش ({unitLabel()})</th>
      <th className="hidden px-3 text-left lg:table-cell">فروش پیشنهادی</th>
      <th className="w-[4.5rem] px-2"><span className="sr-only">تغییر موجودی</span></th>
    </tr></thead>
    <tbody>{items.map((item) => <tr key={item.id}>
      <td className="max-w-0 px-3"><span className="block truncate font-semibold" title={item.name}>{item.name}</span></td>
      {showGroup && <td className="hidden max-w-0 px-3 text-muted md:table-cell"><span className="block truncate">{item.groupLabel || '—'}</span></td>}
      <td className="numbers whitespace-nowrap px-3 text-left">{toPersianDigits(item.stock)} <span className="text-muted">{item.unit}</span>{item.isLow && <span className="ms-1.5 text-[12px] font-semibold text-expense">کمبود</span>}</td>
      <td className="numbers hidden whitespace-nowrap px-3 text-left text-muted lg:table-cell">{formatAmount(item.averageCost || 0)}</td>
      <td className="numbers hidden whitespace-nowrap px-3 text-left sm:table-cell">{formatAmount(item.inventoryValue || 0)}</td>
      <td className="numbers hidden whitespace-nowrap px-3 text-left text-muted lg:table-cell">{item.salePrice ? formatAmount(item.salePrice) : '—'}</td>
      <td className="px-2"><span className="flex justify-end gap-1">
        <button type="button" onClick={() => adjust(item, 1)} className="product-step" aria-label={`افزایش موجودی ${item.name}`}><Plus size={14} aria-hidden="true" /></button>
        <button type="button" onClick={() => adjust(item, -1)} className="product-step" aria-label={`کاهش موجودی ${item.name}`}><Minus size={14} aria-hidden="true" /></button>
      </span></td>
    </tr>)}</tbody>
  </table>;
}

/** ردیف‌های یک دسته: ۵۰ اول، بقیه با دکمه. */
function GroupRows({ items, adjust, name }) {
  const rows = useRowWindow(items);
  return <div className="border-t border-line">
    <ProductTable items={rows.shown} adjust={adjust} showGroup={false} caption={`کالاهای ${name}`} />
    <MoreRows window={rows} label="کالای دیگر" />
  </div>;
}

const LAYOUTS = [['groups', 'به تفکیک دسته', Layers], ['list', 'فهرست کامل', List]];

/**
 * کالاها، فهرستی یا به تفکیک دسته (درخواست کاربر، ۱۴ آبان ۱۴۰۵؛ بکاپ ۱۳۰۲ کالایی). دسته از گروهِ
 * پارسیان، و برای کالای بی‌گروه از واژهٔ اولِ نام (`shared/productGroups.js`).
 *
 * جست‌وجو و فیلترها داخل یک جعبه‌اند (FacetSearch، مثل اشخاص؛ درخواست کاربر ۲۲ آبان ۱۴۰۵): موجودی
 * و دسته. جست‌وجو، فیلترها، نحوهٔ نمایش و دسته‌های بازشده با رفتن و برگشتن نمی‌روند (useStickyState).
 */
function ProductsSection({ products, adjust }) {
  const [query, setQuery] = useStickyState('products.query', '');
  const [stockFilter, setStockFilter] = useStickyState('products.stock', '');
  const [groupFilter, setGroupFilter] = useStickyState('products.group', '');
  const [layout, setLayout] = useStickyState('products.layout', 'groups');
  const [openList, setOpenList] = useStickyState('products.openGroups', []);
  // عضویتِ دسته از همهٔ کالاها ساخته می‌شود، نه از نتیجهٔ جست‌وجو: دسته با تایپ عوض نمی‌شود.
  const groups = useMemo(() => groupProducts(products), [products]);
  const groupOf = useMemo(() => new Map(groups.flatMap((group) => group.items.map((item) => [item.id, group.name]))), [groups]);
  const labelled = useMemo(() => products.map((item) => ({ ...item, groupLabel: groupOf.get(item.id) })), [products, groupOf]);
  // تابع فیلتر پایدار است تا «نمایش بیشتر» با هر رندر به ۵۰ ردیف برنگردد.
  const filter = useMemo(() => {
    const stock = STOCK_FILTERS[stockFilter];
    if (!stock && !groupFilter) return null;
    return (item) => (!stock || stock(item)) && (!groupFilter || item.groupLabel === groupFilter);
  }, [stockFilter, groupFilter]);
  const view = useListView(labelled, { query, keys: productKeys, filter, persist: 'products' });
  // شمار هر گزینه از دیگری اثر می‌گیرد: «نیاز به تأمین» در دستهٔ انتخاب‌شده، و دسته‌ها با فیلتر موجودی.
  const inGroup = useMemo(() => (groupFilter ? labelled.filter((item) => item.groupLabel === groupFilter) : labelled), [labelled, groupFilter]);
  const counts = useMemo(() => Object.fromEntries(Object.entries(STOCK_FILTERS).map(([key, test]) => [key, inGroup.filter(test).length])), [inGroup]);
  const groupCounts = useMemo(() => {
    const stock = STOCK_FILTERS[stockFilter];
    const total = new Map();
    for (const item of labelled) if (!stock || stock(item)) total.set(item.groupLabel, (total.get(item.groupLabel) || 0) + 1);
    return [...total].sort((a, b) => b[1] - a[1]);
  }, [labelled, stockFilter]);
  const visibleGroups = useMemo(() => {
    const matched = new Map();
    for (const item of view.all) {
      if (!matched.has(item.groupLabel)) matched.set(item.groupLabel, []);
      matched.get(item.groupLabel).push(item);
    }
    return groups.filter((group) => matched.has(group.name)).map((group) => ({ ...group, items: matched.get(group.name) }));
  }, [groups, view.all]);
  // با جست‌وجو یا انتخاب یک دسته، دسته‌های جورشده باز می‌شوند (نتیجه کم است)؛ فیلترِ موجودی تنها، هزار کالا را یک‌جا باز نمی‌کند.
  const narrowed = Boolean(query.trim()) || Boolean(groupFilter);
  const openGroups = new Set(openList);
  const toggle = (name) => setOpenList((current) => (current.includes(name) ? current.filter((item) => item !== name) : [...current, name]));
  const clear = () => { setQuery(''); setStockFilter(''); setGroupFilter(''); };
  const facetGroups = [
    { id: 'stock', label: 'موجودی', value: stockFilter, options: [['', 'همه'], ['low', 'نیاز به تأمین', counts.low], ['in-stock', 'موجود', counts['in-stock']], ['empty', 'بی‌موجودی', counts.empty]] },
    ...(groups.length > 1 ? [{ id: 'group', label: 'دسته', value: groupFilter, options: [['', 'همه'], ...groupCounts.map(([name, count]) => [name, name, count])] }] : []),
  ];
  const selectFacet = (group, value) => (group === 'stock' ? setStockFilter(value) : setGroupFilter(value));
  if (!products.length) return <div><h3 className="mb-2 font-semibold">کالاها</h3><ListEmpty view={view} query="" empty="هنوز کالایی تعریف نشده است." /></div>;
  return <div>
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">کالاها</h3>
      <div role="group" aria-label="نحوهٔ نمایش" className="queue-stages">
        {LAYOUTS.map(([id, label, Icon]) => <button key={id} type="button" onClick={() => setLayout(id)} aria-pressed={layout === id}><Icon size={14} aria-hidden="true" />{label}</button>)}
      </div>
    </div>
    <FacetSearch query={query} onQuery={setQuery} groups={facetGroups} onSelect={selectFacet} placeholder="جست‌وجوی نام کالا، دسته یا واحد" />
    {layout === 'list' && <>
      <ListCount view={view} noun="قلم" />
      {view.shown.length
        ? <div className="mt-2 overflow-hidden rounded-lg border border-line bg-surface"><ProductTable items={view.shown} adjust={adjust} /></div>
        : <ListEmpty view={view} query={query} onClear={clear} />}
      <ShowMore view={view} />
    </>}
    {layout === 'groups' && <>
      <p className="mt-3 text-xs text-muted" aria-live="polite">
        <span className="numbers">{toPersianDigits(visibleGroups.length)}</span> دسته · <span className="numbers">{toPersianDigits(view.matched)}</span>
        {view.matched !== view.total ? <> از <span className="numbers">{toPersianDigits(view.total)}</span></> : ''} قلم
      </p>
      {!visibleGroups.length && <ListEmpty view={view} query={query} onClear={clear} />}
      {visibleGroups.length > 0 && <div className="mt-2 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
        {visibleGroups.map((group) => {
          const open = narrowed || openGroups.has(group.name);
          const value = group.items.reduce((sum, item) => sum + Number(item.inventoryValue || 0), 0);
          const low = group.items.filter((item) => item.isLow).length;
          return <section key={group.name}>
            <button type="button" onClick={() => toggle(group.name)} aria-expanded={open} disabled={narrowed}
              className="flex min-h-[44px] w-full items-center gap-3 px-3 py-2 text-right hover:bg-paper disabled:cursor-default disabled:hover:bg-transparent">
              <ChevronDown size={16} aria-hidden="true" className={`shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
              <span className="min-w-0 flex-1 truncate font-semibold">{group.name}{group.source === 'name' && <span className="ms-2 text-[12px] font-normal text-muted">از نام کالا</span>}</span>
              {low > 0 && <span className="numbers shrink-0 text-[12px] font-semibold text-expense">{toPersianDigits(low)} کمبود</span>}
              <span className="numbers shrink-0 text-[12px] text-muted">{toPersianDigits(group.items.length)} قلم</span>
              <span className="numbers hidden w-36 shrink-0 text-left text-[13px] sm:inline">{value > 0 ? formatAmount(value) : '—'}</span>
            </button>
            {open && <GroupRows items={group.items} adjust={adjust} name={group.name} />}
          </section>;
        })}
      </div>}
    </>}
  </div>;
}

export function InventoryPanel({ notify }) {
  const [adding, setAdding] = useState(false);
  const [data, setData] = useState({ products: [], movements: [], summary: {} });
  const [draft, setDraft] = useState({ name: '', stock: '', unit: 'عدد', lowThreshold: '', buyPrice: '', salePrice: '' });
  const load = useCallback(() => api.inventoryOverview().then(setData), []);
  useEffect(() => { load(); }, [load]);
  const save = async (event) => { event.preventDefault(); try { await api.saveProduct(draft); setDraft({ ...draft, name: '', stock: '', lowThreshold: '', buyPrice: '', salePrice: '' }); notify('کالا و موجودی افتتاحیه ثبت شد.'); load(); } catch (error) { notify(error.message); } };
  const adjust = async (item, sign) => {
    const value = await askText(sign > 0 ? `چند ${item.unit} اضافه شد؟` : `چند ${item.unit} کم شد؟`, '', { numeric: true });
    if (!value) return;
    let unitCost = null;
    if (sign > 0) { const cost = await askText(`بهای هر واحد چند ${unitLabel()} است؟`, String(item.averageCost || item.buyPrice || ''), { numeric: true }); if (cost == null) return; unitCost = Number(cost.replace(/\D/g, '')); }
    try { await api.adjustStock(item.id, sign * Math.abs(Number(value)), sign > 0 ? 'افزایش موجودی با شمارش/رسید دستی' : 'کاهش موجودی با شمارش/مصرف دستی', unitCost); notify('تعداد، ارزش موجودی و سند حسابداری اصلاح شد.'); load(); } catch (error) { notify(error.message); }
  };
  // دفترِ پرکالا (بکاپ پارسیان): فرمِ تعریف کالا بسته می‌ماند تا فهرست زیرِ آن گم نشود.
  const showForm = adding || data.products.length === 0;
  const movementLabels = { opening: 'افتتاحیه', purchase: 'خرید', sale: 'فروش', adjustment: 'اصلاح دستی', reversal: 'برگشت',
    production: 'تولید', consumption: 'مصرف در تولید', 'sales-return': 'برگشت از فروش', 'purchase-return': 'برگشت از خرید', surplus: 'اضافات', shortage: 'کسری' };
  return <section className="mt-5 space-y-6">
    <div><h2 className="font-extrabold">انبار و بهای تمام‌شده</h2><p className="mt-1 text-sm leading-7 text-muted">ارزش کالا با روش میانگین موزون محاسبه می‌شود؛ خرید میانگین را به‌روز و فروش، هزینه واقعی کالا را ثبت می‌کند.</p></div>
    <div className="grid grid-cols-3 gap-2"><div className="rounded-xl border border-line bg-surface p-3"><p className="text-xs text-muted">ارزش موجودی</p><b className="numbers mt-2 block text-base sm:text-lg">{formatAmount(data.summary.inventoryValue || 0)}</b><span className="text-xs text-muted">{unitLabel()}</span></div><div className="rounded-xl border border-line bg-surface p-3"><p className="text-xs text-muted">بهای فروش ۳۰ روز</p><b className="numbers mt-2 block text-base text-expense sm:text-lg">{formatAmount(data.summary.cogs30 || 0)}</b><span className="text-xs text-muted">{unitLabel()}</span></div><div className="rounded-xl border border-line bg-surface p-3"><p className="text-xs text-muted">نیاز به تأمین</p><b className="numbers mt-2 block text-base sm:text-lg">{toPersianDigits(data.summary.lowStockCount || 0)}</b><span className="text-xs text-muted">کالا</span></div></div>
    {!showForm && <button type="button" onClick={() => setAdding(true)} className="tap flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line text-sm font-bold text-accent hover:bg-paper"><Plus size={17} /> تعریف کالای تازه</button>}
    {showForm && <form onSubmit={save} className="grid gap-2 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2"><div className="sm:col-span-2"><h3 className="font-extrabold">تعریف کالا</h3><p className="mt-1 text-xs text-muted">برای موجودی اولیه، تعداد و بهای خرید هر واحد را وارد کن.</p></div><input aria-label="نام کالا" required value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="نام کالا" className="tap rounded-lg border border-line px-3" /><input aria-label="واحد" value={draft.unit} onChange={(event) => setDraft({ ...draft, unit: event.target.value })} placeholder="واحد؛ مثلاً عدد یا کیلو" className="tap rounded-lg border border-line px-3" /><input aria-label="موجودی اولیه" inputMode="decimal" value={draft.stock} onChange={(event) => setDraft({ ...draft, stock: event.target.value })} placeholder="موجودی اولیه" className="tap numbers rounded-lg border border-line px-3" /><input aria-label="بهای خرید هر واحد" inputMode="numeric" value={draft.buyPrice} onChange={(event) => setDraft({ ...draft, buyPrice: event.target.value.replace(/\D/g, '') })} placeholder="بهای خرید هر واحد" className="tap numbers rounded-lg border border-line px-3" /><input aria-label="قیمت فروش پیشنهادی" inputMode="numeric" value={draft.salePrice} onChange={(event) => setDraft({ ...draft, salePrice: event.target.value.replace(/\D/g, '') })} placeholder="قیمت فروش پیشنهادی" className="tap numbers rounded-lg border border-line px-3" /><input aria-label="حد هشدار کمبود" inputMode="decimal" value={draft.lowThreshold} onChange={(event) => setDraft({ ...draft, lowThreshold: event.target.value })} placeholder="حد هشدار کمبود" className="tap numbers rounded-lg border border-line px-3" /><button className="tap rounded-lg bg-accent font-bold text-on-fill sm:col-span-2 hover:bg-accent/90 active:bg-accent/80">ثبت کالا و مانده افتتاحیه</button>{data.products.length > 0 && <button type="button" onClick={() => setAdding(false)} className="tap rounded-lg text-sm font-bold text-muted hover:bg-paper sm:col-span-2">بستن</button>}</form>}
    <ProductsSection products={data.products} adjust={adjust} />
    {data.movements.length > 0 && <div><h3 className="mb-2 font-extrabold">آخرین گردش‌ها</h3><div className="divide-y divide-line border-y border-line">{data.movements.slice(0, 12).map((movement) => <article key={movement.id} className="flex min-h-[68px] items-center gap-3 py-3"><div className={`h-2.5 w-2.5 rounded-full ${movement.quantity > 0 ? 'bg-income' : 'bg-expense'}`} /><div className="min-w-0 flex-1"><p className="text-sm font-bold">{movement.productName}</p><p className="mt-1 truncate text-xs text-muted">{movementLabels[movement.movementType] || 'گردش'} · {movement.note || new Intl.DateTimeFormat('fa-IR-u-ca-persian').format(new Date(movement.occurredAt))}</p></div><div className="text-left"><b className={`numbers block text-sm ${movement.quantity > 0 ? 'text-income' : 'text-expense'}`}>{movement.quantity > 0 ? '+' : '−'}{toPersianDigits(Math.abs(movement.quantity))}</b><span className="numbers mt-1 block text-xs text-muted">{formatAmount(Math.abs(movement.valueDelta))} {unitLabel()}</span></div></article>)}</div></div>}
  </section>;
}

/**
 * زبانهٔ «تولید»: ثبت تولید، تولیدهای ثبت‌شده و فرمول‌های پارسیان. تا آبان ۱۴۰۵ ته زبانهٔ
 * موجودی بود و زیر فهرست صدها کالا گم می‌شد؛ کالاها را همان‌جا می‌خواند تا فرمول انتخاب شود.
 */
export function ProductionSection({ notify }) {
  const [products, setProducts] = useState(null);
  const load = useCallback(() => api.inventoryOverview().then((result) => setProducts(result.products || [])).catch((error) => notify(error.message)), [notify]);
  useEffect(() => { load(); }, [load]);
  if (!products) return <p className="mt-5 text-sm text-muted">در حال خواندن کالاها…</p>;
  return <section className="mt-5 space-y-6">
    <h2 className="text-base font-semibold">تولید</h2>
    <ProductionPanel products={products} notify={notify} onChange={load} />
  </section>;
}
