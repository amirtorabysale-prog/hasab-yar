import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

/**
 * اشخاص (پروژهٔ دیزاین، ۲۲ آبان ۱۴۰۵): فیلتر نوع و مانده داخل جعبهٔ جست‌وجو (الگوی Odoo) به‌جای
 * دو ردیف تراشه؛ فهرست یک جدول؛ بدهکار و بستانکار خنثی. و دورهٔ جاری کنار نام دفتر در سرآیند.
 */

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const withVite = async (run) => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try { return await run(vite); } finally { await vite.close(); }
};

test('جعبهٔ جست‌وجو: فیلتر فعال برچسب «گروه: مقدار» با دکمهٔ برداشتن است؛ «همه» برچسب نمی‌سازد', async () => {
  await withVite(async (vite) => {
    const { FacetSearch } = await vite.ssrLoadModule('/src/components/FacetSearch.jsx');
    const groups = (type, balance) => [
      { id: 'type', label: 'نوع طرف حساب', value: type, options: [['', 'همه', 7], ['customer', 'مشتری', 2]] },
      { id: 'balance', label: 'مانده', value: balance, options: [['', 'همه'], ['payable', 'طلبکار از ما', 1]] },
    ];
    const empty = renderToStaticMarkup(React.createElement(FacetSearch, { query: '', onQuery() {}, groups: groups('', ''), onSelect() {}, placeholder: 'جست‌وجوی نام یا شماره' }));
    assert.doesNotMatch(empty, /facet-token/);
    assert.match(empty, /placeholder="جست‌وجوی نام یا شماره"/);
    assert.doesNotMatch(empty, /پاک کردن جست‌وجو و فیلترها/, 'بی جست‌وجو و فیلتر، دکمهٔ پاک کردن نیست');
    const both = renderToStaticMarkup(React.createElement(FacetSearch, { query: '', onQuery() {}, groups: groups('customer', 'payable'), onSelect() {} }));
    assert.equal((both.match(/class="facet-token"/g) || []).length, 2);
    assert.match(both, /نوع طرف حساب:<\/span> مشتری/);
    assert.match(both, /مانده:<\/span> طلبکار از ما/);
    assert.match(both, /aria-label="برداشتن فیلتر نوع طرف حساب"/);
    assert.match(both, /placeholder=""/, 'با فیلتر فعال، متن راهنما جای برچسب‌ها را نمی‌گیرد');
  });
  const component = source('src/components/FacetSearch.jsx');
  // Backspace در جعبهٔ خالی آخرین فیلتر را برمی‌دارد، Escape فهرست را می‌بندد.
  assert.match(component, /event\.key === 'Backspace' && !query && active\.length/);
  assert.match(component, /event\.key === 'Escape'/);
});

test('فهرست اشخاص: جدول، فیلترها در جعبه، نوع همان «سایر» که کنار سطر انتخاب می‌شود، و مانده خنثی', () => {
  const panel = source('src/features/counterparty/CounterpartyCardPanel.jsx');
  assert.match(panel, /<FacetSearch query=\{query\} onQuery=\{setQuery\} groups=\{facetGroups\}/);
  assert.doesNotMatch(panel, /<FilterChips /, 'ردیف تراشهٔ مانده رفت');
  assert.match(panel, /<table className="people-table/);
  assert.match(panel, /const typeLabel = \(contact\) => Object\.fromEntries\(PARTY_TYPES\)\[partyType\(contact\)\];/);
  // پاک کردن از «چیزی پیدا نشد» نوع را هم برمی‌دارد، وگرنه فهرست خالی می‌ماند.
  assert.match(panel, /onClear=\{\(\) => \{ setQuery\(''\); setListFilter\(''\); setType\(''\); \}\}/);
  assert.match(panel, /\{balance > 0 \? 'بد' : 'بس'\}/);
  assert.doesNotMatch(panel.slice(panel.indexOf('function ContactList('), panel.indexOf('const NO_LINES')), /text-income|text-expense/, 'بدهکار و بستانکار در فهرست بی‌رنگ');
  // شمار اشخاص یک بار گفته می‌شود (ListCount)، نه دو بار.
  assert.doesNotMatch(source('src/features/counterparty/AccountCardsPanel.jsx'), /\$\{toPersianDigits\(contacts\.length\)\} طرف حساب/);
});

test('دورهٔ جاری کنار نام دفتر: برچسب ماه و سال، فقط برای دفتر کسب‌وکار', async () => {
  await withVite(async (vite) => {
    const { periodLabel } = await vite.ssrLoadModule('/src/components/PeriodContext.jsx');
    assert.equal(periodLabel('1405-08'), 'آبان ۱۴۰۵');
    assert.equal(periodLabel('1405-12'), 'اسفند ۱۴۰۵');
    assert.equal(periodLabel('1405-01'), 'فروردین ۱۴۰۵');
    assert.equal(periodLabel('1405-13'), '');
    assert.equal(periodLabel(''), '');
    assert.equal(periodLabel(null), '');
  });
  assert.match(source('src/App.jsx'), /<PeriodContext workspaceId=\{access\.workspace\?\.id\} business=\{data\.settings\.profileType === 'business'\} \/>/);
  assert.match(source('src/components/PeriodContext.jsx'), /if \(!business\) \{ setState\(null\); return undefined; \}/);
});
