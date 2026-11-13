import { ListFilter, Search, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { toPersianDigits } from '../lib/format.js';

/**
 * جست‌وجو با فیلتر درون همان جعبه (الگوی Odoo، research/round-2.md) به‌جای ردیف‌های تراشه بالای فهرست.
 * هر فیلتر فعال یک برچسب کوچک داخل جعبه است با «گروه: مقدار» و دکمهٔ ×؛ گزینه‌ها پشت دکمهٔ «فیلتر»
 * هستند و هر کدام شمار خودش را دارد. Backspace در جعبهٔ خالی آخرین فیلتر را برمی‌دارد.
 *
 * `groups` = [{ id, label, value, options: [[value, label, count]] }]؛ مقدار تهی یعنی «همه».
 */
export function FacetSearch({ query, onQuery, groups, onSelect, placeholder = 'جست‌وجو…', label }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const input = useRef(null);
  const menuId = useId();
  const active = groups.filter((group) => group.value);

  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => { if (!root.current?.contains(event.target)) setOpen(false); };
    const escape = (event) => { if (event.key === 'Escape') { setOpen(false); input.current?.focus(); } };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', escape); };
  }, [open]);

  const onKeyDown = (event) => {
    if (event.key === 'Backspace' && !query && active.length) { event.preventDefault(); onSelect(active[active.length - 1].id, ''); }
  };

  return (
    <div ref={root} className="facet-search">
      <div className="facet-box">
        <Search size={16} className="shrink-0 text-muted" aria-hidden="true" />
        {active.map((group) => {
          const option = group.options.find(([value]) => value === group.value);
          return <span key={group.id} className="facet-token">
            <span className="text-muted">{group.label}:</span> {option?.[1]}
            <button type="button" onClick={() => onSelect(group.id, '')} aria-label={`برداشتن فیلتر ${group.label}`}><X size={12} aria-hidden="true" /></button>
          </span>;
        })}
        <input ref={input} type="text" inputMode="search" enterKeyHint="search" value={query} onChange={(event) => onQuery(event.target.value)} onKeyDown={onKeyDown}
          placeholder={active.length ? '' : placeholder} aria-label={label || placeholder} className="min-w-[8rem] flex-1 bg-transparent text-[13px] outline-none" />
        {(query || active.length > 0) && <button type="button" className="facet-clear" onClick={() => { onQuery(''); active.forEach((group) => onSelect(group.id, '')); input.current?.focus(); }} aria-label="پاک کردن جست‌وجو و فیلترها"><X size={14} aria-hidden="true" /></button>}
        {groups.length > 0 && <button type="button" className="facet-toggle" aria-expanded={open} aria-controls={menuId} onClick={() => setOpen(!open)}>
          <ListFilter size={15} aria-hidden="true" />فیلتر
        </button>}
      </div>
      {open && groups.length > 0 && <div id={menuId} className="facet-menu">
        {groups.map((group) => <div key={group.id} role="group" aria-label={group.label} className="facet-group">
          <p>{group.label}</p>
          {group.options.map(([value, text, count]) => <button key={value || 'all'} type="button" aria-pressed={group.value === value}
            onClick={() => { onSelect(group.id, value); setOpen(false); input.current?.focus(); }}>
            <span>{text}</span>{count != null && <span className="numbers text-muted">{toPersianDigits(count)}</span>}
          </button>)}
        </div>)}
      </div>}
    </div>
  );
}
