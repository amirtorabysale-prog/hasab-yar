import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronsDownUp, ChevronsUpDown, Eye, EyeOff, Pencil, Plus, X } from 'lucide-react';
import { api } from '../../lib/api.js';
import { toPersianDigits } from '../../lib/format.js';
import { FilterChips, SearchField } from '../../components/LongList.jsx';
import {
  CHILD_LEVEL, LEVEL_LABEL, buildChartTree, childWidthUnder, countChartLevels, filterChartTree, nextLevelCode,
  previewChildCode, visibleChartNodes,
} from './chartTree.js';

/**
 * نمای درختیِ کدینگ: گروه ← کل ← معین، با باز و بسته‌شدن، جست‌وجو و ویرایش در جا.
 *
 * ویرایش عمداً محدود است: نام، فعال‌بودن، «تفصیلی اجباری» و افزودن زیرحساب. کد، سطح و نوعِ
 * حسابِ موجود عوض نمی‌شود، چون سندها، نگاشت‌ها و فایل انتقال به نرم‌افزار دفتر به آن‌ها تکیه
 * دارند. حذف هم نیست؛ حسابِ بی‌استفاده غیرفعال می‌شود.
 */

const TYPE_DOT = { asset: 'bg-accent', liability: 'bg-warn', equity: 'bg-ink', income: 'bg-income', expense: 'bg-expense' };
const TYPE_OPTIONS = [['asset', 'دارایی'], ['liability', 'بدهی'], ['equity', 'سرمایه'], ['income', 'درآمد'], ['expense', 'هزینه']];
const NAME_STYLE = { group: 'text-[14px] font-extrabold', general: 'text-[13px] font-bold', subsidiary: 'text-[13px]' };
// سطح از روی کد هم خوانده شود: گروه و کل پررنگ، معین کم‌رنگ.
const CODE_STYLE = { group: 'font-extrabold text-ink', general: 'font-bold text-ink', subsidiary: 'text-muted' };
const iconButton = 'grid h-9 w-9 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-paper hover:text-ink disabled:opacity-40';
const field = 'h-10 rounded-lg border border-line bg-paper px-3 text-[13px] outline-none focus:border-accent';

function NewAccountForm({ parent, style, width, rootLevel, busy, onSubmit, onCancel }) {
  const [levelCode, setLevelCode] = useState(() => (parent ? nextLevelCode(parent, style) : ''));
  const [name, setName] = useState('');
  const [type, setType] = useState('asset');
  const level = parent ? CHILD_LEVEL[parent.level] : rootLevel;
  const fullCode = previewChildCode(parent?.code || '', levelCode, { style, width: parent ? childWidthUnder(parent, width) : width });
  const ready = Boolean(fullCode && name.trim());
  const firstField = useRef(null);
  useEffect(() => { firstField.current?.focus(); }, []);

  const submit = (event) => {
    event.preventDefault();
    if (!ready || busy) return;
    onSubmit(parent
      ? { create: true, parentCode: parent.code, levelCode, name: name.trim() }
      : { create: true, code: fullCode, levelCode: fullCode, level, type, name: name.trim() });
  };

  return (
    <form onSubmit={submit} onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onCancel(); } }}
      className="tree-reveal my-1 rounded-xl border border-accent/40 bg-accent/5 p-3">
      <p className="text-[12px] font-bold text-accent">
        {parent ? `${LEVEL_LABEL[level]} تازه زیر «${parent.name}»` : `${LEVEL_LABEL[level]} تازه در ریشهٔ کدینگ`}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 text-[12px] text-muted">
          <span>{parent ? 'کد' : 'کد حساب'}</span>
          {parent && <span dir="ltr" className="numbers text-muted">{toPersianDigits(parent.code)} +</span>}
          <input ref={parent ? firstField : null} dir="ltr" inputMode="numeric" value={levelCode} onChange={(event) => setLevelCode(event.target.value)}
            aria-label={parent ? 'دنبالهٔ کد' : 'کد حساب'} placeholder={parent ? '۰۱' : 'کد'} className={`${field} numbers w-20 text-left`} />
        </label>
        <input ref={parent ? null : firstField} value={name} onChange={(event) => setName(event.target.value)} aria-label="نام حساب" placeholder="نام حساب"
          className={`${field} min-w-40 flex-1`} />
        {!parent && <select value={type} onChange={(event) => setType(event.target.value)} aria-label="نوع حساب" className={`${field} px-2`}>
          {TYPE_OPTIONS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>}
        <button disabled={!ready || busy} className="h-10 rounded-lg bg-accent px-4 text-[13px] font-bold text-on-fill hover:bg-accent/90 disabled:opacity-45">{busy ? 'در حال ثبت…' : 'افزودن'}</button>
        <button type="button" onClick={onCancel} className="h-10 rounded-lg border border-line bg-surface px-3 text-[13px] font-bold text-muted hover:text-ink">انصراف</button>
      </div>
      <p className="mt-2 text-[12px] leading-5 text-muted">
        {fullCode ? <>کد کامل: <b dir="ltr" className="numbers text-ink">{toPersianDigits(fullCode)}</b>. </> : 'کد را بنویس. '}
        {parent && <>نوع از والد می‌آید ({parent.typeLabel}). </>}
        {level === 'subsidiary' ? 'حساب دفترش همان لحظه ساخته می‌شود و در سند قابل انتخاب است. ' : 'این سطح سند نمی‌خورد؛ زیرش معین بساز. '}
        {style === 'segmented' && 'اگر این دفتر به نرم‌افزار دیگری (مثل پارسیان) منتقل می‌شود، همین کد باید آن‌جا هم ساخته شود؛ فایل انتقال کدینگ نمی‌برد.'}
      </p>
    </form>
  );
}

function TreeNode({ node, depth, context }) {
  const { isOpen, toggle, canManage, editingId, setEditingId, addingUnder, setAddingUnder, busyId, save, focusId, setFocusId, searching } = context;
  const open = node.children.length > 0 && isOpen(node);
  const editing = editingId === node.id;
  const adding = addingUnder === node.id;
  const [draft, setDraft] = useState(node.name);
  useEffect(() => { if (editing) setDraft(node.name); }, [editing, node.name]);
  const busy = busyId === node.id;
  const canHaveChildren = node.level !== 'subsidiary';

  const commit = async () => {
    const next = draft.trim();
    if (!next || next === node.name) { setEditingId(null); return; }
    if (await save({ id: node.id, name: next }, 'نام حساب عوض شد.', node.id)) setEditingId(null);
  };

  return (
    <li role="treeitem" aria-expanded={node.children.length ? open : undefined} aria-level={depth + 1} aria-selected={focusId === node.id}
      data-tree-id={node.id} tabIndex={focusId === node.id ? 0 : -1} onFocus={(event) => { if (event.target === event.currentTarget) setFocusId(node.id); }}
      className="tree-item rounded-lg outline-none">
      <div className={`tree-row group flex min-h-11 items-center gap-1.5 rounded-lg px-1.5 transition-colors hover:bg-paper ${depth === 0 ? 'border border-line bg-paper/60' : ''} ${node.active ? '' : 'opacity-55'} ${node.matched ? 'bg-accent/5' : ''}`}>
        {node.children.length
          ? <button type="button" tabIndex={-1} onClick={(event) => { toggle(node); event.currentTarget.closest('[role="treeitem"]')?.focus(); }} aria-label={open ? `بستن ${node.name}` : `باز کردن ${node.name}`}
              className="grid h-9 w-7 shrink-0 place-items-center rounded-md text-muted hover:text-ink">
              <ChevronLeft size={16} aria-hidden="true" className={`transition-transform duration-150 ${open ? '-rotate-90' : ''}`} />
            </button>
          : <span className="grid h-9 w-7 shrink-0 place-items-center" aria-hidden="true"><span className="h-1 w-1 rounded-full bg-line" /></span>}

        <span className={`h-2 w-2 shrink-0 rounded-full ${TYPE_DOT[node.type]}`} title={node.typeLabel} aria-hidden="true" />
        <span dir="ltr" className={`numbers shrink-0 rounded-md px-1.5 py-0.5 text-[12px] group-hover:bg-surface ${depth === 0 ? 'bg-surface' : 'bg-paper'} ${CODE_STYLE[node.level] || 'text-muted'}`}>{toPersianDigits(node.code)}</span>

        {editing
          ? <span className="flex min-w-0 flex-1 items-center gap-1">
              <input autoFocus value={draft} onChange={(event) => setDraft(event.target.value)} aria-label={`نام حساب ${node.code}`} disabled={busy}
                onKeyDown={(event) => { event.stopPropagation(); if (event.key === 'Enter') commit(); if (event.key === 'Escape') setEditingId(null); }}
                className={`${field} h-9 min-w-0 flex-1`} />
              <button type="button" onClick={commit} disabled={busy} aria-label="ذخیرهٔ نام" className={`${iconButton} text-accent`}><Check size={16} /></button>
              <button type="button" onClick={() => setEditingId(null)} aria-label="انصراف" className={iconButton}><X size={16} /></button>
            </span>
          : <button type="button" tabIndex={-1} onClick={(event) => { if (node.children.length) toggle(node); event.currentTarget.closest('[role="treeitem"]')?.focus(); }}
              className={`min-w-0 flex-1 truncate py-1.5 text-right leading-7 ${NAME_STYLE[node.level]}`}>
              {/* فاصلهٔ واقعی لازم است: بی آن، حرف آخر نام به حرف اول برچسب بعدی می‌چسبد («جاریـ‌د»). */}
              {node.name}{' '}
              {depth === 0 && <span className="mr-2 text-[11px] font-normal text-muted">{node.typeLabel}</span>}
              {node.children.length > 0 && !open && !searching && <span className="numbers mr-2 rounded-full border border-line bg-surface px-2 py-0.5 text-[11px] font-normal text-muted">
                {toPersianDigits(node.children.length)} {LEVEL_LABEL[CHILD_LEVEL[node.level]] || 'زیرحساب'}
              </span>}
            </button>}

        {!editing && <span className="flex shrink-0 items-center gap-1 text-[11px] text-muted">
          {node.level === 'subsidiary' && node.requiresAnalytic && <span className="rounded-full border border-accent/40 px-2 py-0.5 text-accent">تفصیلی اجباری</span>}
          {!node.active && <span className="rounded-full border border-line px-2 py-0.5">غیرفعال</span>}
        </span>}

        {canManage && !editing && <span className="tree-actions flex shrink-0 items-center">
          {node.level === 'subsidiary' && <button type="button" tabIndex={-1} disabled={busy} onClick={() => save({ id: node.id, requiresAnalytic: !node.requiresAnalytic },
            node.requiresAnalytic ? 'تفصیلی اجباری برداشته شد.' : 'از این پس این معین بی تفصیلی خروجی نمی‌شود.', node.id)}
            aria-pressed={Boolean(node.requiresAnalytic)} title="نرم‌افزار دفتر برای این معین کد تفصیلی می‌خواهد"
            className="h-9 rounded-lg px-2 text-[11px] font-bold text-muted hover:bg-paper hover:text-ink">{node.requiresAnalytic ? 'بی تفصیلی' : 'تفصیلی'}</button>}
          {canHaveChildren && <button type="button" tabIndex={-1} onClick={() => setAddingUnder(adding ? null : node.id)}
            aria-label={`افزودن ${LEVEL_LABEL[CHILD_LEVEL[node.level]]} زیر ${node.name}`} title={`افزودن ${LEVEL_LABEL[CHILD_LEVEL[node.level]]}`} className={iconButton}><Plus size={16} /></button>}
          <button type="button" tabIndex={-1} onClick={() => setEditingId(node.id)} aria-label={`تغییر نام ${node.name}`} title="تغییر نام (F2)" className={iconButton}><Pencil size={15} /></button>
          <button type="button" tabIndex={-1} disabled={busy} onClick={() => save({ id: node.id, active: !node.active }, node.active ? 'حساب غیرفعال شد.' : 'حساب فعال شد.', node.id)}
            aria-label={node.active ? `غیرفعال کردن ${node.name}` : `فعال کردن ${node.name}`} title={node.active ? 'غیرفعال کردن' : 'فعال کردن'} className={iconButton}>
            {node.active ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </span>}
      </div>

      {(open || adding) && <ul role="group" className="tree-children">
        {adding && <li role="none"><NewAccountForm parent={node} style={context.style} width={context.width} busy={busyId === `new:${node.id}`}
          onCancel={() => setAddingUnder(null)}
          onSubmit={async (payload) => { if (await save(payload, 'حساب تازه به کدینگ افزوده شد.', `new:${node.id}`)) { context.open(node); setAddingUnder(null); } }} /></li>}
        {open && node.children.map((child) => <TreeNode key={child.id} node={child} depth={depth + 1} context={context} />)}
      </ul>}
    </li>
  );
}

export default function ChartTree({ accounts, codingStyle = 'prefix', childCodeWidth = 4, canManage, notify, onChanged }) {
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [opened, setOpened] = useState(null); // null = هنوز پیش‌فرض گذاشته نشده
  const [editingId, setEditingId] = useState(null);
  const [addingUnder, setAddingUnder] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [focusId, setFocusId] = useState(null);
  const treeRef = useRef(null);

  const roots = useMemo(() => buildChartTree(accounts), [accounts]);
  const counts = useMemo(() => countChartLevels(accounts), [accounts]);
  const searching = Boolean(query.trim());
  const shown = useMemo(() => filterChartTree(roots, { query, type, showInactive }), [roots, query, type, showInactive]);

  // پیش‌فرض: فقط سطح اول دیده می‌شود؛ هر شاخه با کلیک باز می‌شود.
  useEffect(() => {
    if (opened === null && roots.length) setOpened(new Set());
  }, [opened, roots]);

  const isOpen = useCallback((node) => (searching ? node.openForSearch || Boolean(opened?.has(node.id)) : Boolean(opened?.has(node.id))), [opened, searching]);
  const setOpen = useCallback((node, value) => setOpened((current) => {
    const next = new Set(current || []);
    if (value) next.add(node.id); else next.delete(node.id);
    return next;
  }), []);
  const toggle = useCallback((node) => setOpen(node, !isOpen(node)), [isOpen, setOpen]);

  const save = useCallback(async (payload, success, busyKey) => {
    setBusyId(busyKey);
    try { await api.saveChartAccount(payload); await onChanged(); notify(success); return true; }
    catch (error) { notify(error.message); return false; }
    finally { setBusyId(null); }
  }, [notify, onChanged]);

  const visible = useMemo(() => visibleChartNodes(shown, isOpen), [shown, isOpen]);
  useEffect(() => {
    if (!visible.length) return;
    if (!visible.some((item) => item.node.id === focusId)) setFocusId(visible[0].node.id);
  }, [visible, focusId]);

  const focusNode = (id) => {
    setFocusId(id);
    requestAnimationFrame(() => treeRef.current?.querySelector(`[data-tree-id="${window.CSS.escape(id)}"]`)?.focus());
  };

  // کلیدهای جهت طبق الگوی درخت؛ صفحه راست‌به‌چپ است، پس «چپ» باز می‌کند و «راست» می‌بندد.
  const onKeyDown = (event) => {
    if (event.target !== event.target.closest('[role="treeitem"]')) return;
    const index = visible.findIndex((item) => item.node.id === focusId);
    if (index < 0) return;
    const { node, parent } = visible[index];
    const move = (target) => { if (target) { event.preventDefault(); focusNode(target.node.id); } };
    if (event.key === 'ArrowDown') move(visible[index + 1]);
    else if (event.key === 'ArrowUp') move(visible[index - 1]);
    else if (event.key === 'Home') move(visible[0]);
    else if (event.key === 'End') move(visible[visible.length - 1]);
    else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (node.children.length && !isOpen(node)) setOpen(node, true);
      else if (node.children.length) focusNode(node.children[0].id);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      if (node.children.length && isOpen(node)) setOpen(node, false);
      else if (parent) focusNode(parent.id);
    } else if (event.key === 'Enter' || event.key === ' ') {
      if (node.children.length) { event.preventDefault(); toggle(node); }
    } else if (event.key === 'F2' && canManage) { event.preventDefault(); setEditingId(node.id); }
  };

  const allParents = useMemo(() => accounts.filter((account) => account.level !== 'subsidiary').map((account) => account.id), [accounts]);
  const rootLevel = roots.some((node) => node.level === 'group') || !roots.length ? 'group' : 'general';
  const context = {
    isOpen, toggle, open: (node) => setOpen(node, true), canManage, editingId, setEditingId, addingUnder, setAddingUnder,
    busyId, save, focusId, setFocusId, searching, style: codingStyle, width: childCodeWidth,
  };
  const typeCount = (id) => accounts.filter((account) => account.type === id && (showInactive || account.active)).length;

  if (!accounts.length) return <p className="py-8 text-center text-sm text-muted">کدینگی برای نمایش نیست.</p>;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <SearchField value={query} onChange={setQuery} placeholder="کد یا نام حساب" className="min-w-52 flex-1" />
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setOpened(new Set(allParents))} aria-label="باز کردن همه" title="باز کردن همه" className={`${iconButton} border border-line bg-surface`}><ChevronsUpDown size={16} /></button>
          <button type="button" onClick={() => setOpened(new Set())} aria-label="بستن همه" title="بستن همه" className={`${iconButton} border border-line bg-surface`}><ChevronsDownUp size={16} /></button>
          {canManage && <button type="button" onClick={() => setAddingUnder(addingUnder === 'root' ? null : 'root')}
            className="flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-[13px] font-bold hover:bg-paper">
            <Plus size={15} aria-hidden="true" />{LEVEL_LABEL[rootLevel]} تازه
          </button>}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <FilterChips label="نوع حساب" value={type} onChange={setType}
          options={[['', 'همه'], ...TYPE_OPTIONS.map(([id, label]) => [id, label, typeCount(id)])]} />
        {counts.inactive > 0 && <label className="flex min-h-9 items-center gap-1.5 text-[12px] text-muted">
          <input type="checkbox" checked={showInactive} onChange={(event) => setShowInactive(event.target.checked)} />
          نمایش {toPersianDigits(counts.inactive)} حساب غیرفعال
        </label>}
      </div>

      <p className="mt-2 text-[12px] text-muted">
        {[counts.group && `${toPersianDigits(counts.group)} گروه`, counts.general && `${toPersianDigits(counts.general)} کل`, counts.subsidiary && `${toPersianDigits(counts.subsidiary)} معین`].filter(Boolean).join(' · ')}
        {codingStyle === 'segmented' && ' · کدینگ سطحی (مانند پارسیان)'}
        {searching && ` · ${toPersianDigits(visible.filter((item) => item.node.matched).length)} مورد پیدا شد`}
      </p>

      {addingUnder === 'root' && <NewAccountForm parent={null} style={codingStyle} width={childCodeWidth} rootLevel={rootLevel} busy={busyId === 'new:root'}
        onCancel={() => setAddingUnder(null)}
        onSubmit={async (payload) => { if (await save(payload, 'حساب تازه به کدینگ افزوده شد.', 'new:root')) setAddingUnder(null); }} />}

      {shown.length === 0
        ? <div className="mt-3 rounded-xl border border-line bg-surface px-4 py-8 text-center text-[13px] text-muted">
            حسابی با این جست‌وجو پیدا نشد.
            <button type="button" onClick={() => { setQuery(''); setType(''); }} className="mr-2 font-bold text-accent">پاک کردن فیلترها</button>
          </div>
        : <ul ref={treeRef} role="tree" aria-label="درخت کدینگ" onKeyDown={onKeyDown} className="chart-tree mt-3 rounded-xl border border-line bg-surface p-2">
            {shown.map((node) => <TreeNode key={node.id} node={node} depth={0} context={context} />)}
          </ul>}

      <p className="mt-2 text-[12px] leading-5 text-muted">
        {canManage
          ? 'نام، فعال‌بودن و «تفصیلی اجباری» از همین‌جا عوض می‌شود و زیر هر گروه یا کل می‌شود حساب تازه ساخت. کد و نوعِ حسابِ موجود عوض نمی‌شود، چون سندها و نگاشت‌ها به آن تکیه دارند. با کلیدهای جهت در درخت حرکت کن؛ F2 نام را ویرایش می‌کند.'
          : 'تغییر کدینگ فقط از نقش مدیر یا مالک انجام می‌شود.'}
      </p>
    </div>
  );
}
