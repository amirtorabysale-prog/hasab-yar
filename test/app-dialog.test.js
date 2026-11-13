import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

/**
 * پنجرهٔ تأیید و پرسش داخل برنامه به‌جای confirm و prompt مرورگر (پروژهٔ دیزاین، ۲۲ آبان ۱۴۰۵؛
 * کاربر: «۱۴ پنجرهٔ prompt و confirm … اینو اوکی کن»). ۳۱ جا در ۱۶ فایل.
 */

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('هیچ پنجرهٔ confirm یا prompt مرورگری در رابط نمانده؛ جایگزین در App سوار است', () => {
  const root = new URL('../src/', import.meta.url);
  const left = readdirSync(root, { recursive: true })
    .map((path) => String(path).replace(/\\/g, '/'))
    .filter((path) => /\.(jsx?|tsx?)$/.test(path) && path !== 'components/AppDialog.jsx')
    .filter((path) => /window\.(confirm|prompt)\(/.test(readFileSync(new URL(path, root), 'utf8')));
  assert.deepEqual(left, []);
  const app = source('src/App.jsx');
  assert.equal((app.match(/<DialogHost \/>/g) || []).length, 1);
});

test('کار برگشت‌ناپذیر دکمهٔ قرمز و برچسب کارش را دارد؛ دلیل‌ها حداقل طول؛ مبلغ‌ها صفحه‌کلید عددی', () => {
  const expectations = [
    ['src/features/ledger/TransactionsPanel.jsx', /confirmLabel: 'حذف تراکنش', danger: true/],
    ['src/features/settings/WorkspacePanel.jsx', /confirmLabel: 'بایگانی دفتر', danger: true/],
    ['src/features/settings/WorkspacePanel.jsx', /confirmLabel: 'حذف دسترسی', danger: true/],
    ['src/features/accounting/YearClosePanel.jsx', /confirmLabel: 'بستن سال مالی', danger: true/],
    ['src/features/accounting/PayrollPanel.jsx', /confirmLabel: 'برگرداندن لیست', danger: true/],
    ['src/features/ledger/ChequesPanel.jsx', /confirmLabel: 'ثبت برگشت چک', danger: true/],
    ['src/features/accounting/AccountingPage.jsx', /minLength: 10, multiline: true, confirmLabel: 'برگشت سند'/],
    ['src/features/accounting/YearClosePanel.jsx', /minLength: 10, multiline: true, confirmLabel: 'بازگشایی سال'/],
    ['src/features/collaboration/AccountingTransferPanel.jsx', /minLength: 8, multiline: true/],
    ['src/features/ledger/InventoryPanel.jsx', /numeric: true/],
    ['src/features/ledger/ObligationsPanel.jsx', /numeric: true, confirmLabel: 'ثبت پرداخت'/],
    ['src/features/tax/TaxPage.jsx', /numeric: true/],
  ];
  for (const [path, pattern] of expectations) assert.match(source(path), pattern, path);
  // تأیید درخواست بی‌دلیل هم مجاز بود (|| '')؛ حداقل طول همان صفر می‌ماند.
  assert.match(source('src/features/accounting/ApprovalRequestsPanel.jsx'), /minLength: 0/);
  // نتیجهٔ async پرسیده‌شده در دریافت دوبارهٔ بستهٔ پارسیان منتظر می‌ماند.
  assert.equal((source('src/features/collaboration/AccountingTransferPanel.jsx').match(/await redownloadOptions\(/g) || []).length, 2);
});

test('پنجره: متن چندخطی، دکمه‌ها، و خاموش بودن «ثبت» تا رسیدن به حداقل طول', async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { DialogHost, askConfirm, askText } = await vite.ssrLoadModule('/src/components/AppDialog.jsx');
    // پیش از سوار شدن میزبان، روی سرور «نه» و null برمی‌گردد — هیچ تأییدی بی‌صدا «بله» نمی‌شود.
    assert.equal(await askConfirm('حذف شود؟'), false);
    assert.equal(await askText('دلیل؟'), null);
    assert.equal(renderToStaticMarkup(React.createElement(DialogHost)), '');
  } finally { await vite.close(); }
  const dialog = source('src/components/AppDialog.jsx');
  assert.match(dialog, /role=\{dialog\.kind === 'confirm' \? 'alertdialog' : 'dialog'\} aria-modal="true" aria-labelledby="app-dialog-title"/);
  assert.match(dialog, /const ref = useSheetA11y\(cancel\);/, 'Escape، تلهٔ فوکوس و برگشت فوکوس');
  assert.match(dialog, /if \(dialog\.kind === 'confirm'\) cancelRef\.current\?\.focus\(\);/, 'فوکوس اول تأیید روی انصراف');
  assert.match(dialog, /<button type="submit" disabled=\{tooShort\}/);
  assert.match(dialog, /String\(dialog\.message\)\.split\('\\n'\)/, 'سطر اول عنوان، بقیه توضیح');
  const css = source('src/styles.css');
  assert.match(css, /\.app-dialog-ok\.is-danger \{ background: rgb\(var\(--c-expense\)\); \}/);
});
