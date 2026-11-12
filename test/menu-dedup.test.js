import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ADMIN_SETTINGS_SECTIONS, MENU, SCREEN_AREAS, SECTION_LABELS, SETTINGS_SECTIONS, searchMenu, sectionLabel, visibleMenu } from '../src/app/menu.js';
import { canonicalRoute } from '../src/app/route.js';
import { SCREENS } from '../shared/experience.js';

/**
 * بررسی بخش‌به‌بخش منو (آبان ۱۴۰۵): هر کار یک جا.
 *
 * خانوادهٔ «یک کار در دو جا» که این‌جا بسته شد:
 *   - تراز آزمایشی: زبانهٔ حسابداری و گزارش‌های حسابداری → فقط گزارش‌ها
 *   - تعریف بانک و صندوق: تنظیمات و کارت حساب → فقط کارت حساب، با یک فرم
 *   - تعریف شخص: طلب و بدهی (فقط نام) و کارت حساب → فقط کارت حساب
 *   - ثبت سند دستی: «سند اصلاحی ساده» و جدول چندسطری → فقط جدول
 *   - کارت «خروجی پارسیان» وقتی خروجی در دسترس است → دیده نمی‌شود
 *
 * و اعضایی که پس از خواندن کد تکراری نبودند و عمداً مانده‌اند (نمونهٔ منفی):
 *   - «کار بانکی با صدا» در تطبیق بانک: ساخت حساب و «واریز/برداشت» میان حساب‌های خودی
 *     را می‌فهمد که مسیر «امروز» بی‌واژهٔ «انتقال» نمی‌فهمد.
 *   - کارت «گردش وجه نقد»: در «امروز» عدد امروز است و در گزارش عدد بازه.
 */
const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('نشانی زبانه‌های جابه‌جاشده به جای تازه می‌رود؛ بقیه دست نمی‌خورند', () => {
  assert.deepEqual(canonicalRoute('accounting', 'trial'), { screen: 'accounting-reports', section: '' });
  assert.deepEqual(canonicalRoute('settings', 'accounts'), { screen: 'ledger', section: 'cards-banks' });
  // منفی: همسایه‌های همان صفحه‌ها و نشانی بی‌بخش.
  assert.deepEqual(canonicalRoute('accounting', 'journals'), { screen: 'accounting', section: 'journals' });
  assert.deepEqual(canonicalRoute('settings', 'backup'), { screen: 'settings', section: 'backup' });
  assert.deepEqual(canonicalRoute('settings'), { screen: 'settings', section: '' });
  assert.deepEqual(canonicalRoute('ledger', 'cards-banks'), { screen: 'ledger', section: 'cards-banks' });
  // مقصد هر جابه‌جایی صفحهٔ واقعی است.
  const screens = new Set(SCREENS.map((screen) => screen.id));
  for (const [from, section] of [['accounting', 'trial'], ['settings', 'accounts']]) assert.ok(screens.has(canonicalRoute(from, section).screen));
  const nav = source('src/app/useScreenNavigation.js');
  assert.match(nav, /canonicalRoute\(target, section\)/, 'ناوبری داخل برنامه');
  assert.match(nav, /canonicalRoute\(route\.screen \|\| 'today', route\.section\)\.screen/, 'نشانی اولِ باز شدن صفحه');
});

test('تراز آزمایشی فقط در گزارش‌های حسابداری است', () => {
  const page = source('src/features/accounting/AccountingPage.jsx');
  assert.doesNotMatch(page, /\['trial',/);
  assert.doesNotMatch(page, /section !== 'trial'/);
  assert.match(source('src/features/reports/AccountingReportsPage.jsx'), /id: 'trial', label: 'تراز آزمایشی'/);
  const groups = visibleMenu(SCREENS.filter((screen) => !screen.hidden));
  assert.equal(searchMenu(groups, 'تراز آزمایشی')[0].item.screen, 'accounting-reports');
  // منفی: نشانگر توازن بالای صفحهٔ حسابداری سر جایش است.
  assert.match(page, /trial\.balanced/);
});

test('ثبت سند دستی یک فرم دارد: جدول چندسطری', () => {
  const page = source('src/features/accounting/AccountingPage.jsx');
  assert.doesNotMatch(page, /سند اصلاحی ساده/);
  assert.doesNotMatch(page, /saveAdjustment/);
  assert.match(page, /<JournalGridPanel /);
  // هر دو مسیر همان نوع سند را می‌ساختند، پس چیزی از دست نرفته است.
  const book = source('server/accounting/journalBook.js');
  assert.match(book, /sourceType: 'manual-batch'[^\n]*entryKind: 'adjustment'/);
});

test('بانک و صندوق یک فرم دارند: در کارت حساب، برای ساختن و ویرایش', () => {
  assert.ok(!SETTINGS_SECTIONS.some(([id]) => id === 'accounts'), 'زبانهٔ «صندوق و بانک» از تنظیمات برداشته شد');
  assert.doesNotMatch(source('src/features/settings/SettingsPage.jsx'), /AccountsPanel|saveAccount/);
  assert.doesNotMatch(source('src/App.jsx'), /AccountsPanel/);
  const cards = source('src/features/counterparty/AccountCardsPanel.jsx');
  assert.doesNotMatch(cards, /function AccountForm/);
  assert.match(cards, /<AccountEditor kind=/, 'ساختن');
  assert.match(cards, /<AccountEditor account=\{account\}/, 'ویرایش از روی کارت همان حساب');
  assert.match(cards, /canManage && account\.kind !== 'petty'/, 'تنخواه از صفحهٔ خودش اداره می‌شود');
  // آنچه فقط فرم تنظیمات داشت نباید گم شده باشد.
  const editor = source('src/features/counterparty/AccountEditor.jsx');
  for (const kept of [/allowNegative/, /detectBank\(draft\.name\)/, /openingBalance/, /ACCOUNT_KINDS\.map/]) assert.match(editor, kept);
  // و آنچه فقط فرم کارت داشت: بانکِ بی‌هویت ذخیره نمی‌شود.
  assert.match(editor, /بانک را از فهرست انتخاب کن/);
  assert.match(source('src/features/ledger/LedgerPage.jsx'), /canManage=\{canManageAccounts\}/);
});

test('شخص فقط در کارت حساب تعریف می‌شود و نام مشابه پرسیده می‌شود', () => {
  const obligations = source('src/features/ledger/ObligationsPanel.jsx');
  assert.doesNotMatch(obligations, /api\.saveContact/);
  assert.match(obligations, /onDefineContact/);
  assert.match(source('src/features/ledger/LedgerPage.jsx'), /onTabChange\?\.\('cards-people'\)/);
  const cards = source('src/features/counterparty/AccountCardsPanel.jsx');
  assert.match(cards, /withCounterpartyConfirmation\(\(counterpartyResolution\) => api\.saveContact\(/);
  // منفی: ثبت طلب و بدهی با نام گفته‌شده همچنان همان‌جاست.
  assert.match(obligations, /api\.saveObligation\(/);
});

test('کارت «خروجی پارسیان» فقط وقتی هست که خروجی در دسترس نیست', () => {
  const card = source('src/features/settings/ExportAccessCard.jsx');
  assert.match(card, /if \(available\) return null;/);
  assert.doesNotMatch(card, /خروجی پارسیان در دسترس است/);
  // منفی: راه‌حل هر حالتِ بسته سر جایش است.
  for (const state of [/حساب شخصی/, /فقط مشاهده/, /در محیط ساده هستی/]) assert.match(card, state);
});

test('اعضایی که تکراری نبودند مانده‌اند', () => {
  assert.match(source('src/features/ledger/ReconciliationPanel.jsx'), /<BankVoicePanel /);
  assert.match(source('src/features/today/TodayPage.jsx'), /export function SummaryCard/);
});

test('مسیر بالای صفحه نام زبانهٔ باز را می‌گوید، نه برگ اول منو', () => {
  assert.equal(sectionLabel('settings', 'backup'), 'پشتیبان');
  assert.equal(sectionLabel('settings', 'problem-reports'), 'گزارش‌های کاربران');
  assert.equal(sectionLabel('chart', 'mapping'), 'نگاشت حساب‌ها');
  assert.equal(sectionLabel('accounting', 'payroll'), 'حقوق و دستمزد');
  assert.equal(sectionLabel('ledger', 'cards-people'), 'اشخاص و شرکت‌ها');
  assert.equal(sectionLabel('ledger', 'obligations'), 'طلب و بدهی');
  assert.equal(sectionLabel('ledger', 'obligations', { profileType: 'personal' }), 'قسط و بدهی');
  // منفی: صفحهٔ بی‌زبانه، بخش ناشناخته و زبانهٔ برداشته‌شده نامی ندارند؛ مسیر به نام برگ برمی‌گردد.
  assert.equal(sectionLabel('review', ''), 'صف بررسی');
  for (const [screen, section] of [['today', ''], ['settings', 'accounts'], ['accounting', 'trial'], ['ledger', 'nope'], ['nowhere', 'x']]) {
    assert.equal(sectionLabel(screen, section), '', `${screen}/${section}`);
  }
  assert.match(source('src/App.jsx'), /sectionLabel\(screen, section, \{ profileType \}\)/);
});

test('هر نام زبانه همان است که خود صفحه روی زبانه نوشته', () => {
  const pages = {
    accounting: 'src/features/accounting/AccountingPage.jsx',
    chart: 'src/features/chart/ChartPage.jsx', collaboration: 'src/features/collaboration/CollaborationPage.jsx',
  };
  for (const [screen, path] of Object.entries(pages)) {
    const page = source(path);
    // زبانه‌ای که در نوار چندصفحه‌ای است، نامش از همان نوار می‌آید (SCREEN_AREAS).
    const shared = new Map(Object.values(SCREEN_AREAS).flatMap(({ tabs }) => tabs.filter(([owner]) => owner === screen).map(([, id, label]) => [id, label])));
    for (const [id, label] of Object.entries(SECTION_LABELS[screen])) {
      if (shared.has(id)) { assert.equal(shared.get(id), label, `${screen}/${id}`); continue; }
      assert.ok(page.includes(`['${id}', '${label}']`), `${screen}/${id}: «${label}» در ${path} نیست`);
    }
  }
  // دفتر مالی نام زبانه را جای دیگری نمی‌نویسد: صفحه و مسیر هر دو از LEDGER_AREAS می‌خوانند.
  assert.match(source('src/features/ledger/LedgerPage.jsx'), /ledgerAreaTabs\(/);
  assert.doesNotMatch(source('src/features/ledger/LedgerPage.jsx'), /'تراکنش‌ها'|'چک‌ها'/);
  assert.deepEqual(Object.keys(SECTION_LABELS.settings), [...SETTINGS_SECTIONS, ...ADMIN_SETTINGS_SECTIONS].map(([id]) => id));
  // هر برگ منو که بخش دارد، نام زبانه هم دارد.
  for (const group of MENU) for (const item of group.items) if (item.section) assert.ok(sectionLabel(item.screen, item.section), `${item.screen}/${item.section}`);
});
