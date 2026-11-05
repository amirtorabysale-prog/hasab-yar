// برگهٔ «موجودی»: تعریف کالا، فهرست کالاها و آخرین گردش‌ها.
//
// از src/features/ledger/LedgerPage.jsx جدا شد؛ بدنهٔ کامپوننت‌ها دست نخورده است.

import { PackageSearch, Plus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FilterChips, ListCount, ListEmpty, SearchField, ShowMore, useListView } from '../../components/LongList.jsx';
import { api } from '../../lib/api.js';
import { formatAmount, toPersianDigits, unitLabel } from '../../lib/format.js';
import { ProductionPanel } from './ProductionPanel.jsx';

const productKeys = (item) => [item.name, item.unit];
const STOCK_FILTERS = {
  low: (item) => Boolean(item.isLow),
  'in-stock': (item) => Number(item.stock) > 0,
  empty: (item) => Number(item.stock) <= 0,
};

export function InventoryPanel({ notify }) {
  const [query, setQuery] = useState('');
  const [stockFilter, setStockFilter] = useState('');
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
  const filter = STOCK_FILTERS[stockFilter] || null;
  const view = useListView(data.products, { query, keys: productKeys, filter });
  const counts = useMemo(() => Object.fromEntries(Object.entries(STOCK_FILTERS).map(([key, test]) => [key, data.products.filter(test).length])), [data.products]);
  // دفترِ پرکالا (بکاپ پارسیان): فرمِ تعریف کالا بسته می‌ماند تا فهرست زیرِ آن گم نشود.
  const showForm = adding || data.products.length === 0;
  const movementLabels = { opening: 'افتتاحیه', purchase: 'خرید', sale: 'فروش', adjustment: 'اصلاح دستی', reversal: 'برگشت',
    production: 'تولید', consumption: 'مصرف در تولید', 'sales-return': 'برگشت از فروش', 'purchase-return': 'برگشت از خرید', surplus: 'اضافات', shortage: 'کسری' };
  return <section className="mt-5 space-y-6">
    <div><h2 className="font-extrabold">انبار و بهای تمام‌شده</h2><p className="mt-1 text-sm leading-7 text-muted">ارزش کالا با روش میانگین موزون محاسبه می‌شود؛ خرید میانگین را به‌روز و فروش، هزینه واقعی کالا را ثبت می‌کند.</p></div>
    <div className="grid grid-cols-3 gap-2"><div className="rounded-xl border border-line bg-surface p-3"><p className="text-xs text-muted">ارزش موجودی</p><b className="numbers mt-2 block text-base sm:text-lg">{formatAmount(data.summary.inventoryValue || 0)}</b><span className="text-xs text-muted">{unitLabel()}</span></div><div className="rounded-xl border border-line bg-surface p-3"><p className="text-xs text-muted">بهای فروش ۳۰ روز</p><b className="numbers mt-2 block text-base text-expense sm:text-lg">{formatAmount(data.summary.cogs30 || 0)}</b><span className="text-xs text-muted">{unitLabel()}</span></div><div className="rounded-xl border border-line bg-surface p-3"><p className="text-xs text-muted">نیاز به تأمین</p><b className="numbers mt-2 block text-base sm:text-lg">{toPersianDigits(data.summary.lowStockCount || 0)}</b><span className="text-xs text-muted">کالا</span></div></div>
    {!showForm && <button type="button" onClick={() => setAdding(true)} className="tap flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line text-sm font-bold text-accent hover:bg-paper"><Plus size={17} /> تعریف کالای تازه</button>}
    {showForm && <form onSubmit={save} className="grid gap-2 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2"><div className="sm:col-span-2"><h3 className="font-extrabold">تعریف کالا</h3><p className="mt-1 text-xs text-muted">برای موجودی اولیه، تعداد و بهای خرید هر واحد را وارد کن.</p></div><input required value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="نام کالا" className="tap rounded-lg border border-line px-3" /><input value={draft.unit} onChange={(event) => setDraft({ ...draft, unit: event.target.value })} placeholder="واحد؛ مثلاً عدد یا کیلو" className="tap rounded-lg border border-line px-3" /><input inputMode="decimal" value={draft.stock} onChange={(event) => setDraft({ ...draft, stock: event.target.value })} placeholder="موجودی اولیه" className="tap numbers rounded-lg border border-line px-3" /><input inputMode="numeric" value={draft.buyPrice} onChange={(event) => setDraft({ ...draft, buyPrice: event.target.value.replace(/\D/g, '') })} placeholder="بهای خرید هر واحد" className="tap numbers rounded-lg border border-line px-3" /><input inputMode="numeric" value={draft.salePrice} onChange={(event) => setDraft({ ...draft, salePrice: event.target.value.replace(/\D/g, '') })} placeholder="قیمت فروش پیشنهادی" className="tap numbers rounded-lg border border-line px-3" /><input inputMode="decimal" value={draft.lowThreshold} onChange={(event) => setDraft({ ...draft, lowThreshold: event.target.value })} placeholder="حد هشدار کمبود" className="tap numbers rounded-lg border border-line px-3" /><button className="tap rounded-lg bg-accent font-bold text-on-fill sm:col-span-2 hover:bg-accent/90 active:bg-accent/80">ثبت کالا و مانده افتتاحیه</button>{data.products.length > 0 && <button type="button" onClick={() => setAdding(false)} className="tap rounded-lg text-sm font-bold text-muted hover:bg-paper sm:col-span-2">بستن</button>}</form>}
    <div><h3 className="mb-2 font-extrabold">کالاها</h3>{data.products.length > 0 && <div className="space-y-2"><SearchField value={query} onChange={setQuery} placeholder="جست‌وجوی نام کالا یا واحد" /><FilterChips label="فیلتر موجودی" value={stockFilter} onChange={setStockFilter} options={[['', 'همه'], ['low', 'نیاز به تأمین', counts.low], ['in-stock', 'موجود', counts['in-stock']], ['empty', 'بی‌موجودی', counts.empty]]} /></div>}{data.products.length > 0 && <ListCount view={view} noun="قلم" />}{view.shown.length ? <div className="mt-2 divide-y divide-line border-y border-line">{view.shown.map((item) => <article key={item.id} className={`grid min-h-[94px] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-3 ${item.isLow ? 'bg-warn-bg/60' : ''}`}><PackageSearch className={item.isLow ? 'text-expense' : 'text-muted'} /><div className="min-w-0"><p className="font-bold">{item.name}</p><p className="mt-1 text-xs text-muted">میانگین خرید {formatAmount(item.averageCost || 0)} · ارزش {formatAmount(item.inventoryValue || 0)} {unitLabel()}</p><p className={`mt-1 text-xs ${item.isLow ? 'font-bold text-expense' : 'text-muted'}`}>{item.isLow ? 'موجودی به حد تأمین رسیده' : `فروش پیشنهادی ${formatAmount(item.salePrice || 0)} ${unitLabel()}`}</p></div><div className="text-left"><b className="numbers block">{toPersianDigits(item.stock)} {item.unit}</b><div className="mt-2 flex gap-1"><button onClick={() => adjust(item, 1)} className="tap grid place-items-center rounded-lg border border-income text-income" aria-label="افزایش موجودی"><Plus size={17} /></button><button onClick={() => adjust(item, -1)} className="tap grid place-items-center rounded-lg border border-expense text-expense" aria-label="کاهش موجودی">−</button></div></div></article>)}</div> : <ListEmpty view={view} query={query} onClear={() => { setQuery(''); setStockFilter(''); }} empty="هنوز کالایی تعریف نشده است." />}<ShowMore view={view} /></div>
    {data.movements.length > 0 && <div><h3 className="mb-2 font-extrabold">آخرین گردش‌ها</h3><div className="divide-y divide-line border-y border-line">{data.movements.slice(0, 12).map((movement) => <article key={movement.id} className="flex min-h-[68px] items-center gap-3 py-3"><div className={`h-2.5 w-2.5 rounded-full ${movement.quantity > 0 ? 'bg-income' : 'bg-expense'}`} /><div className="min-w-0 flex-1"><p className="text-sm font-bold">{movement.productName}</p><p className="mt-1 truncate text-xs text-muted">{movementLabels[movement.movementType] || 'گردش'} · {movement.note || new Intl.DateTimeFormat('fa-IR-u-ca-persian').format(new Date(movement.occurredAt))}</p></div><div className="text-left"><b className={`numbers block text-sm ${movement.quantity > 0 ? 'text-income' : 'text-expense'}`}>{movement.quantity > 0 ? '+' : '−'}{toPersianDigits(Math.abs(movement.quantity))}</b><span className="numbers mt-1 block text-xs text-muted">{formatAmount(Math.abs(movement.valueDelta))} {unitLabel()}</span></div></article>)}</div></div>}
    <ProductionPanel products={data.products} notify={notify} onChange={load} />
  </section>;
}
