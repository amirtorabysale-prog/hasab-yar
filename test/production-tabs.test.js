import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * بخش تولید (کاربر، ۲۲ آبان ۱۴۰۵: «بخش تولید خیلی بهم ریخته و طولانیه بدون فیلتر و دسترسی پذیری
 * مشخصی»): چهار زبانه با شمار به‌جای یک ستون بلند، هر فهرست جدول با جست‌وجو و فیلتر، تاریخچهٔ
 * پارسیان بی‌برش ۴۰ ردیفی، و فیلدهای برچسب‌دار.
 */

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('چهار زبانه با نقش tab و پنل وصل؛ زبانهٔ بی‌داده به ثبت تولید برمی‌گردد', () => {
  const panel = source('src/features/ledger/ProductionPanel.jsx');
  assert.match(panel, /role="tablist" aria-label="بخش‌های تولید"/);
  assert.match(panel, /role="tab" id=\{`production-tab-\$\{id\}`\} aria-controls=\{`production-panel-\$\{id\}`\} aria-selected=\{active === id\}/);
  assert.match(panel, /role="tabpanel" id=\{`production-panel-\$\{active\}`\} aria-labelledby=\{`production-tab-\$\{active\}`\}/);
  assert.match(panel, /const \[tab, setTab\] = useStickyState\('production\.tab', 'record'\);/);
  assert.match(panel, /const active = tabs\.some\(\(\[id\]\) => id === tab\) \? tab : 'record';/);
  // زبانه‌های پارسیان فقط وقتی بکاپ داده دارد.
  assert.match(panel, /\.\.\.\(parsian\.formulas\.length \? \[\['formulas'/);
  assert.match(panel, /\.\.\.\(parsian\.runs\.length \? \[\['parsian'/);
});

test('هر فهرست تولید جست‌وجو و فیلتر ماندگار دارد؛ تاریخچهٔ پارسیان دیگر در ۴۰ ردیف بریده نمی‌شود', () => {
  const panel = source('src/features/ledger/ProductionPanel.jsx');
  assert.doesNotMatch(panel, /\.slice\(0, 40\)/);
  for (const key of ['production.runs.query', 'production.formulas.query', 'production.formulas.priced', 'production.parsian.query', 'production.parsian.state']) {
    assert.match(panel, new RegExp(`useStickyState\\('${key.replace(/\./g, '\\.')}'`), key);
  }
  for (const persist of ['production.runs', 'production.formulas', 'production.parsian']) assert.match(panel, new RegExp(`persist: '${persist.replace(/\./g, '\\.')}'`));
  // فیلتر وضعیت تاریخچه: فاصله با بهای مصرف، بی‌فاکتور مصرف، هم‌خوان.
  assert.match(panel, /\['gap', 'فاصله با بهای مصرف', counts\.gap\], \['missing', 'بی‌فاکتور مصرف', counts\.missing\], \['clean', 'هم‌خوان', counts\.clean\]/);
  // جعبهٔ بی‌گروه دکمهٔ «فیلتر» خالی نشان نمی‌دهد.
  assert.match(source('src/components/FacetSearch.jsx'), /\{groups\.length > 0 && <button type="button" className="facet-toggle"/);
});

test('فرم ثبت: هر فیلد برچسب دارد، مقدار مصرف بیش از موجودی aria-invalid و هشدار زنده می‌گیرد', () => {
  const panel = source('src/features/ledger/ProductionPanel.jsx');
  assert.match(panel, /<label className="text-\[12px\] text-muted">تعداد تولید/);
  assert.match(panel, /ariaLabel="محصول تولیدشده"/);
  assert.match(panel, /aria-label=\{`مقدار مصرف \$\{name\}`\} aria-invalid=\{short \|\| undefined\}/);
  assert.match(panel, /aria-label=\{`حذف \$\{name\}`\}/);
  assert.match(panel, /<p role="status" className="text-\[13px\] text-expense">/);
  // دکمهٔ ثبت تمام‌عرض نیست و صفحه پاراگراف توضیح بالای عنوان ندارد.
  assert.doesNotMatch(panel, /tap w-full rounded-lg bg-accent/);
  assert.doesNotMatch(source('src/features/ledger/InventoryPanel.jsx'), /مواد اولیه از موجودی کم و کالای ساخته‌شده با بهای همان مواد اضافه می‌شود/);
});
