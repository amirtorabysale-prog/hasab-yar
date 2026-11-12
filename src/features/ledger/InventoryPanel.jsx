// برگهٔ «موجودی»: تعریف کالا، فهرست کالاها و آخرین گردش‌ها.
//
// از src/features/ledger/LedgerPage.jsx جدا شد؛ بدنهٔ کامپوننت‌ها دست نخورده است.

import { PackageSearch, Plus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, Layers, List } from 'lucide-react';
import { FilterChips, ListCount, ListEmpty, MoreRows, SearchField, ShowMore, useListView, useRowWindow } from '../../components/LongList.jsx';
import { groupProducts } from '../../../shared/productGroups.js';
import { api } from '../../lib/api.js';
import { formatAmount, toPersianDigits, unitLabel } from '../../lib/format.js';
import { ProductionPanel } from './ProductionPanel.jsx';

const productKeys = (item) => [item.name, item.unit, item.groupName];
const STOCK_FILTERS = {
  low: (item) => Boolean(item.isLow),
  'in-stock': (item) => Number(item.stock) > 0,
  empty: (item) => Number(item.stock) <= 0,
};

function ProductRow({ item, adjust }) {
  return <article className={`grid min-h-[94px] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-3 ${item.isLow ? 'bg-warn-bg/60' : ''}`}><PackageSearch className={item.isLow ? 'text-expense' : 'text-muted'} /><div className="min-w-0"><p className="font-bold">{item.name}</p><p className="mt-1 text-xs text-muted">میانگین خرید {formatAmount(item.averageCost || 0)} · ارزش {formatAmount(item.inventoryValue || 0)} {unitLabel()}</p><p className={`mt-1 text-xs ${item.isLow ? 'font-bold text-expense' : 'text-muted'}`}>{item.isLow ? 'موجودی به حد تأمین رسیده' : `فروش پیشنهادی ${formatAmount(item.salePrice || 0)} ${unitLabel()}`}</p></div><div className="text-left"><b className="numbers block">{toPersianDigits(item.stock)} {item.unit}</b><div className="mt-2 flex gap-1"><button onClick={() => adjust(item, 1)} className="tap grid place-items-center rounded-lg border border-income text-income" aria-label="افزایش موجودی"><Plus size={17} /></button><button onClick={() => adjust(item, -1)} className="tap grid place-items-center rounded-lg border border-expense text-expense" aria-label="کاهش موجودی">−</button></div></div></article>;
}

/** ردیف‌های یک دسته: ۵۰ اول، بقیه با دکمه. */
function GroupRows({ items, adjust }) {
  const rows = useRowWindow(items);
  return <div className="divide-y divide-line border-t border-line">
    {rows.shown.map((item) => <ProductRow key={item.id} item={item} adjust={adjust} />)}
    <MoreRows window={rows} label="کالای دیگر" />
  </div>;
}

const LAYOUTS = [['groups', 'به تفکیک دسته', Layers], ['list', 'فهرست کامل', List]];

/**
 * کالاها، فهرستی یا به تفکیک دسته (درخواست کاربر، ۱۴ آبان ۱۴۰۵؛ بکاپ ۱۳۰۲ کالایی). دسته از گروهِ
 * پارسیان، و برای کالای بی‌گروه از واژهٔ اولِ نام (`shared/productGroups.js`). جست‌وجو و فیلترِ
 * موجودی در هر دو حالت؛ در حالتِ دسته فقط دسته‌هایی که کالای جورشده دارند، و با جست‌وجو باز.
 */
function ProductsSection({ products, adjust }) {
  const [query, setQuery] = useState('');
  const [stockFilter, setStockFilter] = useState('');
  const [layout, setLayout] = useState('groups');
  const [openGroups, setOpenGroups] = useState(() => new Set());
  const filter = STOCK_FILTERS[stockFilter] || null;
  const view = useListView(products, { query, keys: productKeys, filter });
  const counts = useMemo(() => Object.fromEntries(Object.entries(STOCK_FILTERS).map(([key, test]) => [key, products.filter(test).length])), [products]);
  // عضویتِ دسته از همهٔ کالاها ساخته می‌شود، نه از نتیجهٔ جست‌وجو: دسته با تایپ عوض نمی‌شود.
  const groups = useMemo(() => groupProducts(products), [products]);
  const groupOf = useMemo(() => new Map(groups.flatMap((group) => group.items.map((item) => [item.id, group.name]))), [groups]);
  const visibleGroups = useMemo(() => {
    const matched = new Map();
    for (const item of view.all) {
      const name = groupOf.get(item.id);
      if (!matched.has(name)) matched.set(name, []);
      matched.get(name).push(item);
    }
    return groups.filter((group) => matched.has(group.name)).map((group) => ({ ...group, items: matched.get(group.name) }));
  }, [groups, groupOf, view.all]);
  // با جست‌وجو دسته‌های جورشده باز می‌شوند (نتیجه کم است)؛ فیلترِ موجودی تنها، هزار کالا را یک‌جا باز نمی‌کند.
  const narrowed = Boolean(query.trim());
  const toggle = (name) => setOpenGroups((current) => {
    const next = new Set(current);
    if (next.has(name)) next.delete(name); else next.add(name);
    return next;
  });
  const clear = () => { setQuery(''); setStockFilter(''); };
  if (!products.length) return <div><h3 className="mb-2 font-extrabold">کالاها</h3><ListEmpty view={view} query="" empty="هنوز کالایی تعریف نشده است." /></div>;
  return <div>
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-extrabold">کالاها</h3>
      <div role="group" aria-label="نحوهٔ نمایش" className="flex rounded-lg border border-line bg-surface p-0.5 text-xs font-bold">
        {LAYOUTS.map(([id, label, Icon]) => <button key={id} type="button" onClick={() => setLayout(id)} aria-pressed={layout === id}
          className={`flex min-h-9 items-center gap-1.5 rounded-md px-3 ${layout === id ? 'bg-accent/10 text-accent' : 'text-muted hover:text-ink'}`}><Icon size={15} aria-hidden="true" />{label}</button>)}
      </div>
    </div>
    <div className="space-y-2">
      <SearchField value={query} onChange={setQuery} placeholder="جست‌وجوی نام کالا، دسته یا واحد" />
      <FilterChips label="فیلتر موجودی" value={stockFilter} onChange={setStockFilter}
        options={[['', 'همه'], ['low', 'نیاز به تأمین', counts.low], ['in-stock', 'موجود', counts['in-stock']], ['empty', 'بی‌موجودی', counts.empty]]} />
    </div>
    {layout === 'list' && <>
      <ListCount view={view} noun="قلم" />
      {view.shown.length
        ? <div className="mt-2 divide-y divide-line border-y border-line">{view.shown.map((item) => <ProductRow key={item.id} item={item} adjust={adjust} />)}</div>
        : <ListEmpty view={view} query={query} onClear={clear} />}
      <ShowMore view={view} />
    </>}
    {layout === 'groups' && <>
      <p className="mt-3 text-xs text-muted" aria-live="polite">
        <span className="numbers">{toPersianDigits(visibleGroups.length)}</span> دسته · <span className="numbers">{toPersianDigits(view.matched)}</span>
        {view.matched !== view.total ? <> از <span className="numbers">{toPersianDigits(view.total)}</span></> : ''} قلم
      </p>
      {!visibleGroups.length && <ListEmpty view={view} query={query} onClear={clear} />}
      {visibleGroups.length > 0 && <div className="mt-2 divide-y divide-line border-y border-line">
        {visibleGroups.map((group) => {
          const open = narrowed || openGroups.has(group.name);
          const value = group.items.reduce((sum, item) => sum + Number(item.inventoryValue || 0), 0);
          const low = group.items.filter((item) => item.isLow).length;
          return <section key={group.name}>
            <button type="button" onClick={() => toggle(group.name)} aria-expanded={open} disabled={narrowed}
              className="flex min-h-[60px] w-full items-center gap-3 py-2 text-right hover:bg-paper disabled:cursor-default disabled:hover:bg-transparent">
              <ChevronDown size={18} aria-hidden="true" className={`shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-extrabold">{group.name}</span>
                <span className="block text-xs text-muted">
                  <span className="numbers">{toPersianDigits(group.items.length)}</span> قلم
                  {value > 0 && <> · ارزش <span className="numbers">{formatAmount(value)}</span> {unitLabel()}</>}
                  {group.source === 'name' && ' · از نام کالا'}
                </span>
              </span>
              {low > 0 && <span className="numbers shrink-0 rounded-full bg-warn-bg px-2 py-0.5 text-[11px] font-bold text-expense">{toPersianDigits(low)} کمبود</span>}
            </button>
            {open && <GroupRows items={group.items} adjust={adjust} />}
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
    const value = window.prompt(sign > 0 ? `چند ${item.unit} اضافه شد؟` : `چند ${item.unit} کم شد؟`);
    if (!value) return;
    let unitCost = null;
    if (sign > 0) { const cost = window.prompt(`بهای هر واحد چند ${unitLabel()} است؟`, String(item.averageCost || item.buyPrice || '')); if (cost == null) return; unitCost = Number(cost.replace(/\D/g, '')); }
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
    {showForm && <form onSubmit={save} className="grid gap-2 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2"><div className="sm:col-span-2"><h3 className="font-extrabold">تعریف کالا</h3><p className="mt-1 text-xs text-muted">برای موجودی اولیه، تعداد و بهای خرید هر واحد را وارد کن.</p></div><input required value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="نام کالا" className="tap rounded-lg border border-line px-3" /><input value={draft.unit} onChange={(event) => setDraft({ ...draft, unit: event.target.value })} placeholder="واحد؛ مثلاً عدد یا کیلو" className="tap rounded-lg border border-line px-3" /><input inputMode="decimal" value={draft.stock} onChange={(event) => setDraft({ ...draft, stock: event.target.value })} placeholder="موجودی اولیه" className="tap numbers rounded-lg border border-line px-3" /><input inputMode="numeric" value={draft.buyPrice} onChange={(event) => setDraft({ ...draft, buyPrice: event.target.value.replace(/\D/g, '') })} placeholder="بهای خرید هر واحد" className="tap numbers rounded-lg border border-line px-3" /><input inputMode="numeric" value={draft.salePrice} onChange={(event) => setDraft({ ...draft, salePrice: event.target.value.replace(/\D/g, '') })} placeholder="قیمت فروش پیشنهادی" className="tap numbers rounded-lg border border-line px-3" /><input inputMode="decimal" value={draft.lowThreshold} onChange={(event) => setDraft({ ...draft, lowThreshold: event.target.value })} placeholder="حد هشدار کمبود" className="tap numbers rounded-lg border border-line px-3" /><button className="tap rounded-lg bg-accent font-bold text-on-fill sm:col-span-2 hover:bg-accent/90 active:bg-accent/80">ثبت کالا و مانده افتتاحیه</button>{data.products.length > 0 && <button type="button" onClick={() => setAdding(false)} className="tap rounded-lg text-sm font-bold text-muted hover:bg-paper sm:col-span-2">بستن</button>}</form>}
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
    <div><h2 className="font-extrabold">تولید</h2><p className="mt-1 text-sm leading-7 text-muted">مواد اولیه از موجودی کم و کالای ساخته‌شده با بهای همان مواد اضافه می‌شود.</p></div>
    <ProductionPanel products={products} notify={notify} onChange={load} />
  </section>;
}
