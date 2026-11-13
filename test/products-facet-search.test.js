import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * کالاها مثل اشخاص (درخواست کاربر، ۲۲ آبان ۱۴۰۵: «توی بخش کالا ها هم مثل اشخاص اون فیلتر رو بیار سمت
 * چپ جستجو و روش کار کن»): موجودی و دسته داخل جعبهٔ جست‌وجو، و فهرست جدول فشرده به‌جای کارت.
 */

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('فیلتر کالاها داخل جعبهٔ جست‌وجو: موجودی و دسته، با شمار هر گزینه', () => {
  const panel = source('src/features/ledger/InventoryPanel.jsx');
  assert.match(panel, /<FacetSearch query=\{query\} onQuery=\{setQuery\} groups=\{facetGroups\}/);
  assert.doesNotMatch(panel, /<FilterChips /);
  assert.doesNotMatch(panel, /<SearchField /);
  assert.match(panel, /\{ id: 'stock', label: 'موجودی'/);
  assert.match(panel, /\{ id: 'group', label: 'دسته'/);
  // تابع فیلتر پایدار است؛ وگرنه «نمایش بیشتر» با هر رندر به ۵۰ ردیف برمی‌گشت.
  assert.match(panel, /const filter = useMemo\(\(\) => \{/);
  // با انتخاب یک دسته، دستهٔ جورشده باز است (مثل جست‌وجو).
  assert.match(panel, /const narrowed = Boolean\(query\.trim\(\)\) \|\| Boolean\(groupFilter\);/);
});

test('جدول کالا به‌جای کارت: کمبود یک واژهٔ کوچک است، نه زمینهٔ رنگی؛ دکمه‌های موجودی خنثی', () => {
  const panel = source('src/features/ledger/InventoryPanel.jsx');
  assert.match(panel, /<table className="product-table/);
  assert.doesNotMatch(panel, /function ProductRow\(/);
  assert.doesNotMatch(panel, /bg-warn-bg\/60/);
  assert.doesNotMatch(panel, /border-income text-income|border-expense text-expense/);
  assert.match(panel, /aria-label=\{`افزایش موجودی \$\{item\.name\}`\}/);
  assert.match(panel, /\{item\.isLow && <span className="ms-1\.5 text-\[12px\] font-semibold text-expense">کمبود<\/span>\}/);
});
