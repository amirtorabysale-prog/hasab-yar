import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

/**
 * جست‌وجو و فیلتر فهرست‌ها با باز کردن یک ردیف یا رفتن به صفحهٔ دیگر پاک نمی‌شوند.
 *
 * گزارش کاربر (۲۲ آبان ۱۴۰۵): «بخش اشخاص و شرکت ها وقتی توی جستجو فیلتر میگذاری و یکی از همونارو
 * انتخاب میکنی میری توی صفحش و برگشت میزنی فیلتر ها پاک میشن». ریشه: فهرست و کارت جای هم نشان
 * داده می‌شوند و حالت فهرست با باز شدن کارت از بین می‌رفت. همین ضعف در همهٔ فهرست‌هایی بود که
 * جست‌وجو یا فیلتر داشتند؛ همه حالا از useStickyState می‌خوانند.
 */

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const memoryStorage = () => {
  const map = new Map();
  return { getItem: (key) => (map.has(key) ? map.get(key) : null), setItem: (key, value) => map.set(key, String(value)), removeItem: (key) => map.delete(key), _map: map };
};

test('مقدار ماندگار جدا برای هر دفتر خوانده می‌شود و خرابی حافظه به مقدار پیش‌فرض برمی‌گردد', async () => {
  const previous = { session: globalThis.sessionStorage, local: globalThis.localStorage };
  globalThis.sessionStorage = memoryStorage();
  globalThis.localStorage = memoryStorage();
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { readSticky } = await vite.ssrLoadModule('/src/lib/stickyState.js');
    globalThis.localStorage.setItem('hesab-yar-workspace', 'office-a');
    globalThis.sessionStorage.setItem('hesab-yar-list:office-a:people.type', JSON.stringify('customer'));
    assert.equal(readSticky('people.type', ''), 'customer');
    // دفتر دیگر فیلتر دفتر «الف» را نمی‌بیند.
    globalThis.localStorage.setItem('hesab-yar-workspace', 'office-b');
    assert.equal(readSticky('people.type', ''), '');
    // «همه» وقتی پیش‌فرض «باز» است، خودش یک انتخاب است.
    globalThis.sessionStorage.setItem('hesab-yar-list:office-b:cheques.status', JSON.stringify(''));
    assert.equal(readSticky('cheques.status', 'open'), '');
    globalThis.sessionStorage.setItem('hesab-yar-list:office-b:journal.page', '{bad json');
    assert.equal(readSticky('journal.page', 1), 1);
  } finally {
    await vite.close();
    globalThis.sessionStorage = previous.session;
    globalThis.localStorage = previous.local;
  }
  const hook = source('src/lib/stickyState.js');
  assert.match(hook, /sessionStorage/, 'زبانهٔ تازه از صفر شروع می‌کند، نه از فیلتر هفتهٔ پیش');
  assert.match(hook, /if \(resolved === initial\) sessionStorage\.removeItem\(scoped\);/);
});

test('خانوادهٔ فهرست‌ها: هر فهرست با جست‌وجو یا فیلتر از useStickyState می‌خواند', () => {
  const lists = {
    'src/features/counterparty/CounterpartyCardPanel.jsx': ['people.query', 'people.balance', 'people.type'],
    'src/features/ledger/InventoryPanel.jsx': ['products.query', 'products.stock', 'products.group', 'products.layout', 'products.openGroups'],
    'src/features/ledger/ObligationsPanel.jsx': ['obligations.query', 'obligations.filter'],
    'src/features/ledger/ChequesPanel.jsx': ['cheques.query', 'cheques.status'],
    'src/features/ledger/InvoicesPanel.jsx': ['invoices.filter'],
    'src/features/ledger/ParsianInvoiceArchive.jsx': ['parsianArchive.kind', 'parsianArchive.query'],
    'src/features/ledger/TransactionsPanel.jsx': ['transactions.query', 'transactions.type'],
    'src/features/chart/ChartPage.jsx': ['chartMapping.query', 'chartMapping.filter'],
    'src/features/accounting/JournalExplorer.jsx': ['journal.query', 'journal.search', 'journal.state', 'journal.page'],
    'src/features/review/ReviewQueuePage.jsx': ['reviewQueue.stage'],
  };
  for (const [path, keys] of Object.entries(lists)) {
    const text = source(path);
    for (const key of keys) assert.match(text, new RegExp(`useStickyState\\('${key.replace('.', '\\.')}'`), `${path}: ${key}`);
  }
  // دفتر اسناد با باز شدن صفحه را به ۱ برنمی‌گرداند.
  assert.doesNotMatch(source('src/features/accounting/JournalExplorer.jsx'), /useEffect\(\(\) => \{ setPage\(1\);/);
});

test('برگشت از کارت: همان جای اسکرول و همان شمار ردیف‌های بازشده', () => {
  const people = source('src/features/counterparty/CounterpartyCardPanel.jsx');
  assert.match(people, /onBack=\{listReturn\.back\}/);
  assert.match(people, /<ContactList contacts=\{merged\} onOpen=\{listReturn\.open\}/);
  assert.match(people, /persist: 'people'/);
  const banks = source('src/features/counterparty/AccountCardsPanel.jsx');
  assert.match(banks, /onBack=\{listReturn\.back\}/);
  assert.equal((banks.match(/onOpen=\{listReturn\.open\}/g) || []).length, 2, 'بانک‌ها و صندوق‌ها');
  const lists = source('src/components/LongList.jsx');
  // سوار شدن دوبارهٔ فهرست شمار ردیف‌ها را به ۵۰ برنمی‌گرداند؛ جست‌وجو یا فیلتر تازه چرا.
  assert.match(lists, /if \(!mounted\.current\) \{ mounted\.current = true; return; \}/);
});
