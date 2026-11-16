// منطق خالصِ درخت کدینگ — جدا از کامپوننت تا آزمون‌پذیر باشد.
import { queryMatcher, searchText } from '../../lib/listSearch.js';
import { normalizePersian } from '../../../shared/normalize.js';

const digits = (value) => normalizePersian(String(value ?? '')).replace(/\D/g, '');

/** فهرست تختِ حساب‌ها (با `parentCode`) → ریشه‌ها با `children`، به ترتیب کد. */
export function buildChartTree(accounts = []) {
  const nodes = new Map(accounts.map((account) => [account.code, { ...account, children: [] }]));
  const roots = [];
  for (const node of nodes.values()) {
    const parent = node.parentCode ? nodes.get(node.parentCode) : null;
    (parent ? parent.children : roots).push(node);
  }
  const byCode = (first, second) => first.code.localeCompare(second.code, 'en', { numeric: true });
  const sort = (list) => { list.sort(byCode); list.forEach((node) => sort(node.children)); return list; };
  return sort(roots);
}

/**
 * درختِ فیلترشده: گره‌ای می‌ماند که خودش یا یکی از زیرشاخه‌هایش با جست‌وجو و نوع جور باشد.
 * `matched` روی گره می‌گوید خودش جور بود (برای پررنگ‌کردن)، نه فقط نیاکانش.
 */
export function filterChartTree(roots, { query = '', type = '', showInactive = true } = {}) {
  const searching = Boolean(query.trim());
  const matches = queryMatcher(query);
  // زیرشاخهٔ کاملِ گره‌ای که خودش پیدا شده: بسته می‌ماند ولی باز کردنش فرزندها را نشان می‌دهد.
  const plain = (node) => (!showInactive && !node.active ? null
    : { ...node, children: node.children.map(plain).filter(Boolean), matched: false, openForSearch: false });
  const walk = (node) => {
    if (!showInactive && !node.active) return null;
    const hits = node.children.map(walk).filter(Boolean);
    const self = (!type || node.type === type) && (!searching || matches(searchText(node.code, node.name)));
    if (!self && !hits.length) return null;
    const children = hits.length || !searching ? hits : node.children.map(plain).filter(Boolean);
    return { ...node, children, matched: searching && self, openForSearch: searching && hits.length > 0 };
  };
  return roots.map(walk).filter(Boolean);
}

/** شمار گره‌ها در هر سطح، برای خط خلاصهٔ بالای درخت. */
export function countChartLevels(accounts = []) {
  const counts = { group: 0, general: 0, subsidiary: 0, inactive: 0 };
  for (const account of accounts) {
    if (counts[account.level] != null) counts[account.level] += 1;
    if (!account.active) counts.inactive += 1;
  }
  return counts;
}

/** گره‌های دیده‌شدنی به ترتیب صفحه، برای حرکت با کلیدهای جهت. */
export function visibleChartNodes(roots, isOpen) {
  const list = [];
  const walk = (node, depth, parent) => {
    list.push({ node, depth, parent });
    if (node.children.length && isOpen(node)) node.children.forEach((child) => walk(child, depth + 1, node));
  };
  roots.forEach((root) => walk(root, 0, null));
  return list;
}

/**
 * کد کاملِ فرزند تازه — همان قاعدهٔ `composeChildChartCode` سرور، برای پیش‌نمایش.
 * سرور حرف آخر را می‌زند؛ این فقط نشان می‌دهد چه ساخته خواهد شد.
 */
export function previewChildCode(parentCode, levelCode, { style = 'prefix', width = 4 } = {}) {
  const parent = digits(parentCode);
  const part = digits(levelCode);
  if (!part) return '';
  if (!parent) return part;
  return style === 'segmented' ? `${parent}${String(Number(part)).padStart(width, '0')}` : `${parent}${part}`;
}

/** پهنای دنبالهٔ کد زیر همین والد (از فرزندهای موجودش)، وگرنه پیش‌فرض دفتر. */
export function childWidthUnder(node, fallback = 4) {
  const counts = new Map();
  for (const child of node?.children || []) {
    if (!child.code.startsWith(node.code)) continue;
    const width = child.code.length - node.code.length;
    counts.set(width, (counts.get(width) || 0) + 1);
  }
  return [...counts.entries()].sort((first, second) => second[1] - first[1])[0]?.[0] || fallback;
}

/** اولین کد سطحِ آزاد زیر یک والد: یکی بیشتر از بزرگ‌ترینِ موجود، با همان شمار رقم. */
export function nextLevelCode(node, style = 'prefix') {
  const parts = (node?.children || []).map((child) => (child.levelCode || child.code.slice(node.code.length)));
  if (!parts.length) return style === 'segmented' ? '1' : '01';
  const max = Math.max(...parts.map((part) => Number(part) || 0));
  const next = String(max + 1);
  if (style === 'segmented') return next;
  const length = Math.max(...parts.map((part) => part.length));
  return next.length > length ? '' : next.padStart(length, '0');
}

export const CHILD_LEVEL = { group: 'general', general: 'subsidiary' };
export const LEVEL_LABEL = { group: 'گروه', general: 'کل', subsidiary: 'معین' };
