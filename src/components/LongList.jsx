// فهرست‌های بلند — کالا، اشخاص، طلب و بدهی، فاکتورهای بایگانی، گردش حساب.
//
// بکاپ سنگینِ پارسیان ۱۳۰۲ کالا آورد و برگهٔ «کالاها» همه را یک‌جا می‌ساخت؛ منوی کشوییِ کالا در
// هر ردیف فاکتور هم همه را داشت. همهٔ فهرست‌ها یک الگو دارند تا ظاهر و رفتارشان یکی بماند:
// کادر جست‌وجو، شمارنده، چیپ‌های فیلتر، ۵۰ ردیفِ اول و «نمایش بیشتر»، و حالتِ «پیدا نشد» که
// راه برگشت دارد. منوی کشوییِ بلند جایش را به `SearchPicker` می‌دهد: با تایپ چند حرف پیدا می‌شود.

import { Check, ChevronDown, Search, X } from 'lucide-react';
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import { matchesQuery, queryMatcher, searchText } from '../lib/listSearch.js';
import { toPersianDigits } from '../lib/format.js';
import { useStickyState } from '../lib/stickyState.js';

export const LIST_STEP = 50;
export { matchesQuery, searchText };

/**
 * فیلتر، جست‌وجو و نمایشِ تدریجی. `keys(item)` متن‌هایی است که جست‌وجو در آن‌ها می‌گردد.
 * جست‌وجو با `useDeferredValue` است تا تایپ روی فهرستِ هزار ردیفی کند نشود.
 */
export function useListView(items, { query = '', keys, filter = null, step = LIST_STEP, persist = '' } = {}) {
  const deferred = useDeferredValue(query);
  const indexed = useMemo(() => (items || []).map((item) => [item, searchText(...keys(item))]), [items, keys]);
  const matched = useMemo(() => {
    const matches = deferred.trim() ? queryMatcher(deferred) : null;
    return indexed.filter(([item, text]) => (!filter || filter(item)) && (!matches || matches(text))).map(([item]) => item);
  }, [indexed, filter, deferred]);
  // با `persist` شمار ردیف‌های بازشده هم با برگشت از کارت می‌ماند؛ وگرنه کسی که تا ردیف ۱۵۰ رفته بود
  // دوباره ۵۰ ردیف می‌دید و جای اسکرولش در فهرست نبود (src/lib/stickyState.js).
  const [stickyLimit, setStickyLimit] = useStickyState(`${persist || 'unused'}.limit`, step);
  const [localLimit, setLocalLimit] = useState(step);
  const limit = persist ? stickyLimit : localLimit;
  const setLimit = persist ? setStickyLimit : setLocalLimit;
  // جست‌وجو یا فیلتر تازه از ۵۰ ردیف اول شروع می‌کند؛ ولی سوار شدن دوبارهٔ همان فهرست نه.
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    setLimit(step);
  }, [deferred, filter, step]); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    shown: matched.slice(0, limit),
    all: matched,
    matched: matched.length,
    total: (items || []).length,
    hasMore: matched.length > limit,
    more: () => setLimit((value) => value + step),
    stale: deferred !== query,
  };
}

/**
 * پنجرهٔ ردیف‌های یک گردش (کارت حساب). گردشِ زمانی با ماندهٔ جاری از ته نشان داده می‌شود
 * (`fromEnd`: تازه‌ترین ردیف‌ها، دکمهٔ «قدیمی‌تر» بالای فهرست)؛ فهرستِ تازه‌به‌کهنه از سر.
 * `rows` باید آرایهٔ پایدار باشد (نه `x || []` در هر رندر)، وگرنه پنجره هر بار از نو می‌شود.
 */
export function useRowWindow(rows, { fromEnd = false, step = LIST_STEP } = {}) {
  const [limit, setLimit] = useState(step);
  useEffect(() => { setLimit(step); }, [rows, step]);
  const list = rows || [];
  const shown = fromEnd ? list.slice(Math.max(0, list.length - limit)) : list.slice(0, limit);
  return { shown, hidden: Math.max(0, list.length - limit), more: () => setLimit((value) => value + step) };
}

export function MoreRows({ window: rowWindow, label = 'ردیف قدیمی‌تر' }) {
  if (!rowWindow.hidden) return null;
  return (
    <button type="button" onClick={rowWindow.more} className="tap my-2 w-full rounded-lg border border-dashed border-line text-[13px] font-bold text-accent hover:bg-paper">
      نمایش <span className="numbers">{toPersianDigits(Math.min(LIST_STEP, rowWindow.hidden))}</span> {label}
      <span className="numbers mr-1 text-[11px] font-normal text-muted">(<span>{toPersianDigits(rowWindow.hidden)}</span> مانده)</span>
    </button>
  );
}

export function SearchField({ value, onChange, placeholder, label, className = '' }) {
  return (
    <label className={`flex min-h-12 items-center gap-2 rounded-lg border border-line bg-surface px-3 focus-within:border-accent ${className}`}>
      <Search size={18} className="shrink-0 text-muted" aria-hidden="true" />
      {/* type=text: «search» دکمهٔ پاک‌کردنِ خودِ مرورگر را هم کنار دکمهٔ ما می‌گذاشت (دو ×). */}
      <input type="text" inputMode="search" enterKeyHint="search" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder}
        aria-label={label || placeholder} className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
      {value && <button type="button" onClick={() => onChange('')} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted hover:bg-paper hover:text-ink" aria-label="پاک کردن جست‌وجو"><X size={16} /></button>}
    </label>
  );
}

/** چیپ‌های فیلتر؛ `options` = [[value, label, count?]]. شمارِ صفر هم دیده می‌شود تا فیلترِ خالی غافلگیر نکند. */
export function FilterChips({ options, value, onChange, label = 'فیلتر' }) {
  return (
    <div role="group" aria-label={label} className="scrollbar-none -mx-1 flex gap-1.5 overflow-x-auto px-1 py-0.5">
      {options.map(([key, text, count]) => {
        const active = value === key;
        return (
          <button key={key || 'all'} type="button" onClick={() => onChange(key)} aria-pressed={active}
            className={`min-h-9 shrink-0 rounded-full border px-3 text-xs font-bold transition-colors ${active ? 'border-accent bg-accent/10 text-accent' : 'border-line bg-surface text-muted hover:text-ink'}`}>
            {text}{count != null && <span className="numbers mr-1 font-normal opacity-80">{toPersianDigits(count)}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** «۵۰ از ۱۳۰۲» زیر کادر جست‌وجو. */
export function ListCount({ view, noun }) {
  const filtered = view.matched !== view.total;
  return (
    <p className="mt-3 text-xs text-muted" aria-live="polite">
      {filtered
        ? <><b className="numbers text-ink">{toPersianDigits(view.matched)}</b> از <span className="numbers">{toPersianDigits(view.total)}</span> {noun}</>
        : <><span className="numbers">{toPersianDigits(view.total)}</span> {noun}</>}
    </p>
  );
}

export function ShowMore({ view }) {
  if (!view.hasMore) return null;
  const next = Math.min(LIST_STEP, view.matched - view.shown.length);
  return (
    <div className="mt-3 flex flex-col items-center gap-1">
      <button type="button" onClick={view.more} className="tap w-full rounded-lg border border-line bg-surface text-sm font-bold text-accent hover:bg-paper sm:w-auto sm:px-8">
        نمایش <span className="numbers">{toPersianDigits(next)}</span> مورد بعدی
      </button>
      <span className="numbers text-[11px] text-muted">{toPersianDigits(view.shown.length)} از {toPersianDigits(view.matched)}</span>
    </div>
  );
}

/** فهرستِ خالی: یا هنوز چیزی نیست (`empty`)، یا جست‌وجو چیزی پیدا نکرد — با راهِ برگشت. */
export function ListEmpty({ view, query, onClear, empty }) {
  const searching = view.total > 0;
  return (
    <div className="mt-2 rounded-xl border border-dashed border-line px-4 py-8 text-center text-[13px] leading-7 text-muted">
      {searching ? <>
        <p>{query?.trim() ? <>برای «<b className="text-ink">{query.trim()}</b>» چیزی پیدا نشد.</> : 'با این فیلتر چیزی نیست.'}</p>
        <p className="text-xs">بخشی از نام یا کد را بنویس، یا فیلتر را بردار.</p>
        {onClear && <button type="button" onClick={onClear} className="tap mt-2 rounded-lg px-4 text-sm font-bold text-accent hover:bg-paper">همه را نشان بده</button>}
      </> : empty}
    </div>
  );
}

const PICKER_LIMIT = 30;

// گزینه‌های انتخاب‌گر از همان آرایهٔ داده، یک بار برای هر آرایه (نه در هر رندر فرم).
const optionCache = new WeakMap();
const cached = (list, kind, build) => {
  if (!Array.isArray(list)) return [];
  const byKind = optionCache.get(list) || {};
  if (!byKind[kind]) { byKind[kind] = list.map(build); optionCache.set(list, byKind); }
  return byKind[kind];
};
export const contactOptions = (contacts) => cached(contacts, 'contact', (contact) => ({ value: contact.id, label: contact.name, hint: contact.phone || '' }));
export const productOptions = (products) => cached(products, 'product', (product) => ({ value: product.id, label: product.name,
  hint: product.stock != null ? `موجودی ${toPersianDigits(product.stock)} ${product.unit || ''}`.trim() : '' }));
export const ledgerAccountOptions = (accounts) => cached(accounts, 'ledger', (account) => ({ value: account.id,
  label: account.code ? `${toPersianDigits(account.code)} · ${account.name}` : account.name }));

/**
 * جایگزینِ `<select>` برای فهرستِ بلند (کالا، شخص، حساب). `options` = [{ value, label, hint? }].
 * کادر بسته برچسبِ انتخاب‌شده را نشان می‌دهد؛ با کلیک یا تایپ، ۳۰ نتیجهٔ اول باز می‌شود.
 * صفحه‌کلید: بالا/پایین، Enter، Escape. `emptyLabel` گزینهٔ «هیچ‌کدام» است (مثل «بدون شخص»).
 */
export function SearchPicker({ value, onChange, options, placeholder = 'جست‌وجو…', emptyLabel = null, ariaLabel, className = '', disabled = false, inputProps = {} }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const root = useRef(null);
  const input = useRef(null);
  const listId = useId();
  // نمایهٔ جست‌وجو فقط وقتی فهرست باز است: جدولِ نگاشتِ کدینگ صدها انتخاب‌گر دارد.
  const indexed = useMemo(() => (open ? options.map((option) => [option, searchText(option.label, option.hint)]) : []), [open, options]);
  const selected = options.find((option) => String(option.value) === String(value ?? '')) || null;
  // همهٔ یافته‌ها یک بار فیلتر می‌شوند؛ «۳۰ نتیجهٔ اول» و «چند مورد دیگر» هر دو از همین می‌خوانند.
  const { results, matchedCount } = useMemo(() => {
    if (!open) return { results: [], matchedCount: 0 };
    const needle = searchText(query.trim());
    if (!needle) return { results: options.slice(0, PICKER_LIMIT), matchedCount: options.length };
    const matches = queryMatcher(query);
    const hits = indexed.filter(([, text]) => matches(text));
    // کدی که با رقم‌های تایپ‌شده شروع می‌شود جلوتر از کدی است که آن رقم‌ها را فقط در میانه دارد («۱۱» → ۱۱۰۰ پیش از ۶۱۱۰).
    const found = [...hits.filter(([, text]) => text.startsWith(needle)), ...hits.filter(([, text]) => !text.startsWith(needle))].map(([option]) => option);
    return { results: found.slice(0, PICKER_LIMIT), matchedCount: hits.length };
  }, [open, indexed, options, query]);
  const rows = emptyLabel != null && !query.trim() ? [{ value: '', label: emptyLabel, empty: true }, ...results] : results;
  const hidden = matchedCount - results.length;

  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => { if (!root.current?.contains(event.target)) { setOpen(false); setQuery(''); } };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  useEffect(() => { setActive(0); }, [query, open]);

  const choose = (option) => { onChange(option.empty ? '' : option.value, option.empty ? null : option); setOpen(false); setQuery(''); };
  const onKey = (event) => {
    if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); setActive((index) => Math.min(index + 1, rows.length - 1)); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive((index) => Math.max(index - 1, 0)); }
    // Ctrl+Enter مال میزبان است (ثبت سند)، نه انتخاب گزینه.
    else if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey && open && rows[active]) { event.preventDefault(); choose(rows[active]); }
    else if (event.key === 'Escape') { setOpen(false); setQuery(''); }
    // عادت سپیدار و پارسیان: کد را بنویس و Tab بزن. نتیجهٔ اول انتخاب می‌شود و فوکوس جلو می‌رود.
    else if (event.key === 'Tab' && open) { if (query.trim() && rows[active] && !rows[active].empty) choose(rows[active]); else { setOpen(false); setQuery(''); } }
    // کلیدی که فهرست مصرف نکرد به میزبان می‌رسد (مثلاً Enter با فهرست بسته در گرید سند = سطر بعد).
    if (!event.defaultPrevented) inputProps.onKeyDown?.(event);
  };
  const { onKeyDown: _hostKeyDown, onFocus: hostFocus, ...hostInput } = inputProps;

  return (
    <div ref={root} className={`relative min-w-0 ${className}`}>
      <div className={`tap flex min-w-0 items-center gap-1 rounded-lg border bg-surface px-3 ${open ? 'border-accent' : 'border-line'} ${disabled ? 'opacity-50' : ''}`}>
        <input ref={input} role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list" aria-label={ariaLabel || placeholder}
          aria-activedescendant={open && rows[active] ? `${listId}-${active}` : undefined} disabled={disabled}
          value={open ? query : (selected?.label || '')} placeholder={open ? placeholder : (selected ? '' : (emptyLabel || placeholder))}
          {...hostInput} onFocus={(event) => { setOpen(true); hostFocus?.(event); }} onChange={(event) => { setQuery(event.target.value); setOpen(true); }} onKeyDown={onKey}
          className="min-w-0 flex-1 truncate bg-transparent text-[13px] outline-none" />
        <ChevronDown size={16} className={`shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </div>
      {open && (
        <ul id={listId} role="listbox" className="absolute right-0 top-full z-40 mt-1 w-[min(88vw,360px)] min-w-full max-h-72 overflow-y-auto rounded-xl border border-line bg-surface py-1 shadow-lg">
          {rows.map((option, index) => {
            const isSelected = !option.empty && String(option.value) === String(value ?? '');
            return (
              <li key={option.empty ? '__none' : option.value} id={`${listId}-${index}`} role="option" aria-selected={isSelected}
                onPointerDown={(event) => event.preventDefault()} onClick={() => choose(option)} onPointerEnter={() => setActive(index)}
                className={`flex min-h-11 cursor-pointer items-center gap-2 px-3 py-2 text-[13px] ${index === active ? 'bg-paper' : ''} ${option.empty ? 'text-muted' : ''}`}>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 block font-bold leading-5">{option.label}</span>
                  {option.hint && <span className="numbers block truncate text-[11px] text-muted">{option.hint}</span>}
                </span>
                {isSelected && <Check size={16} className="shrink-0 text-accent" aria-hidden="true" />}
              </li>
            );
          })}
          {!rows.length && <li className="px-3 py-4 text-center text-xs text-muted">برای «{query.trim()}» چیزی پیدا نشد.</li>}
          {hidden > 0 && <li className="border-t border-line px-3 py-2 text-center text-[11px] text-muted"><span className="numbers">{toPersianDigits(hidden)}</span> مورد دیگر — بیشتر بنویس تا پیدا شود</li>}
        </ul>
      )}
    </div>
  );
}
