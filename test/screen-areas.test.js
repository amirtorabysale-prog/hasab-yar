import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MENU, SCREEN_AREAS, findMenuItem, screenAreaOf, screenAreaTabs, searchMenu, sectionLabel, visibleMenu } from '../src/app/menu.js';
import { canonicalRoute } from '../src/app/route.js';
import { SCREENS, screensFor } from '../shared/experience.js';
import { profileDefinition } from '../shared/product.js';

/**
 * بازچینی منو، گام سوم (آبان ۱۴۰۵): نوار زبانه‌ای که زبانه‌هایش در صفحه‌های جدا هستند.
 *
 *   «صف حسابدار»: صف بررسی · کارتابل اسناد (از حسابداری آمد) · تنظیم صف (از پایین همان صفحه)
 *   «ورود و تحویل داده»: بکاپ پارسیان و ورود از اکسل (از کدینگ) · تحویل · سؤال و پاسخ
 *   «ابزارها»ی خزانه پخش شد: رسید ← تراکنش‌ها، پرسش ← گزارش، بستن صندوق ← بانک‌ها و صندوق
 *
 * خانواده: هر راه رسیدن به زبانه (برگ منو، نشانی قدیمی، جست‌وجو، مسیر بالای صفحه) و هر نقش.
 * منفی‌ها: زبانه‌ای که کاربر صفحه‌اش را ندارد دیده نمی‌شود؛ DNA مالی و پایلوت جابه‌جا نشدند.
 */
const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const ledgerTabs = profileDefinition('business').ledgerTabs;
const ids = (context) => screensFor(context).map((screen) => screen.id);
const all = visibleMenu(SCREENS.filter((screen) => !screen.hidden), { ledgerTabs });

test('منو ده گروه دارد و هر گروه یک موضوع', () => {
  assert.deepEqual(MENU.map((group) => group.label), [
    'میز کار', 'خزانه و بانک', 'اشخاص', 'خرید، فروش و انبار', 'حسابداری و اسناد', 'صف حسابدار',
    'کدینگ و اطلاعات پایه', 'گزارش‌ها', 'ورود و تحویل داده', 'DNA مالی', 'تنظیمات',
  ]);
  // منفی: DNA مالی گروه خودش را نگه داشته (خواستهٔ ۲۹ مهر) و پایلوت زیر گزارش‌ها مانده،
  // چون حسابدارهای دفتر خودشان زمان‌سنج پارسیان را از همان صفحه می‌زنند.
  assert.deepEqual(MENU.find((group) => group.id === 'dna').items.map((item) => item.screen), ['dna']);
  assert.ok(MENU.find((group) => group.id === 'reports').items.some((item) => item.screen === 'pilot'));
});

test('هر صفحه و بخش به زبانهٔ درستِ نوار خودش می‌رسد', () => {
  const cases = [
    ['review', '', 'review', 'review/'], ['review', 'policy', 'review', 'review/policy'], ['review', 'nope', 'review', 'review/'],
    ['accounting', 'worklist', 'review', 'accounting/worklist'],
    ['chart', 'parsian', 'data', 'chart/parsian'], ['chart', 'import', 'data', 'chart/import'],
    ['collaboration', 'delivery', 'data', 'collaboration/delivery'], ['collaboration', '', 'data', 'collaboration/delivery'],
    ['collaboration', 'questions', 'data', 'collaboration/questions'],
  ];
  for (const [screen, section, area, tab] of cases) assert.deepEqual(screenAreaOf(screen, section), { area, tab }, `${screen}/${section}`);
  // منفی: بقیهٔ زبانه‌های همان صفحه‌ها در نوار چندصفحه‌ای نیستند.
  for (const [screen, section] of [['accounting', 'journals'], ['accounting', 'payroll'], ['chart', 'chart'], ['chart', 'mapping'], ['ledger', ''], ['today', '']]) {
    assert.equal(screenAreaOf(screen, section), null, `${screen}/${section}`);
  }
  // هر زبانهٔ نوار، کلید خودش را برمی‌گرداند.
  for (const { tabs } of Object.values(SCREEN_AREAS)) for (const [screen, section] of tabs) assert.equal(screenAreaOf(screen, section).tab, `${screen}/${section}`);
});

test('منو و مسیر بالای صفحه: هر زبانه زیر گروه نوار خودش', () => {
  const at = (screen, section) => { const found = findMenuItem(all, screen, section); return `${found.group.label} › ${sectionLabel(screen, section) || found.item.label}`; };
  assert.equal(at('accounting', 'worklist'), 'صف حسابدار › کارتابل اسناد');
  assert.equal(at('review', 'policy'), 'صف حسابدار › تنظیم صف');
  assert.equal(at('review', ''), 'صف حسابدار › صف بررسی');
  assert.equal(at('chart', 'parsian'), 'ورود و تحویل داده › بکاپ پارسیان');
  assert.equal(at('chart', 'import'), 'ورود و تحویل داده › ورود از اکسل');
  assert.equal(at('collaboration', 'questions'), 'ورود و تحویل داده › سؤال و پاسخ');
  // منفی: همسایه‌ها سر جایشان.
  assert.equal(at('accounting', 'payroll'), 'حسابداری و اسناد › حقوق و دستمزد');
  assert.equal(at('chart', 'dimensions'), 'کدینگ و اطلاعات پایه › تفصیلی و مرکز هزینه');
});

test('هر زبانه فقط با مجوز صفحهٔ خودش دیده می‌شود', () => {
  const keys = (area, context) => screenAreaTabs(area, ids(context)).map(([key]) => key);
  // مالک حرفه‌ای همه را دارد.
  assert.deepEqual(keys('data', { role: 'owner', experience: 'professional' }), ['chart/parsian', 'chart/import', 'collaboration/delivery', 'collaboration/questions']);
  assert.deepEqual(keys('review', { role: 'owner', experience: 'professional' }), ['review/', 'accounting/worklist', 'review/policy']);
  // حسابدار کدینگ ندارد (مدیر به بالا)، پس بکاپ و اکسل را نمی‌بیند — مثل پیش از این.
  assert.deepEqual(keys('data', { role: 'accountant', experience: 'professional' }), ['collaboration/delivery', 'collaboration/questions']);
  assert.deepEqual(keys('review', { role: 'accountant', experience: 'professional' }), ['review/', 'accounting/worklist', 'review/policy']);
  // محیط ساده هیچ‌کدام را ندارد.
  assert.deepEqual(keys('data', { role: 'owner', experience: 'simple' }), []);
  assert.deepEqual(keys('review', { role: 'owner', experience: 'simple' }), []);
  // جست‌وجوی منو هم همان مرز را دارد.
  const accountant = visibleMenu(screensFor({ role: 'accountant', experience: 'professional' }), { ledgerTabs });
  assert.ok(!searchMenu(accountant, 'بکاپ پارسیان').some(({ item }) => item.screen === 'chart'));
  // نوار با کمتر از دو زبانه نشان داده نمی‌شود.
  assert.match(source('src/app/ScreenAreaTabs.jsx'), /if \(tabs\.length < 2\) return null;/);
});

test('جست‌وجوی منو زبانه را مستقیم باز می‌کند', () => {
  const first = (query) => { const { item } = searchMenu(all, query)[0]; return `${item.screen}/${item.section || ''}`; };
  assert.equal(first('کارتابل'), 'accounting/worklist');
  assert.equal(first('قانون ثبت خودکار'), 'review/policy');
  assert.equal(first('بکاپ پارسیان'), 'chart/parsian');
  assert.equal(first('اکسل'), 'chart/import');
  assert.equal(first('خروجی پارسیان'), 'collaboration/delivery');
  assert.equal(first('رسید'), 'ledger/transactions');
  assert.equal(first('بستن صندوق'), 'ledger/cards-banks');
  assert.equal(first('از دفترت بپرس'), 'report/');
  // منفی: «ابزارها» دیگر مقصدی نیست.
  assert.ok(!searchMenu(all, 'ابزارها').some(({ item }) => item.section === 'tools'));
});

test('نشانی‌های کهنه به جای تازه می‌روند', () => {
  assert.deepEqual(canonicalRoute('ledger', 'tools'), { screen: 'ledger', section: 'transactions' });
  assert.deepEqual(canonicalRoute('review', 'automation-policy'), { screen: 'review', section: 'policy' });
  // منفی: نشانی‌هایی که هنوز درست‌اند دست نمی‌خورند.
  for (const [screen, section] of [['accounting', 'worklist'], ['chart', 'parsian'], ['chart', 'import'], ['collaboration', 'questions'], ['review', '']]) {
    assert.deepEqual(canonicalRoute(screen, section), { screen, section });
  }
});

test('صفحه‌ها: هر چیز جابه‌جاشده در جای تازه‌اش هست و از جای قبلی رفته', () => {
  const app = source('src/App.jsx');
  assert.match(app, /screen === 'accounting' && section === 'worklist'[^\n]*<WorklistPage [^\n]*<ScreenAreaTabs area="review"/);
  assert.match(app, /screen === 'accounting' && section !== 'worklist'[^\n]*<AccountingPage /);
  assert.match(app, /<ReviewQueuePage [^\n]*section=\{section\}[^\n]*<ScreenAreaTabs area="review"/);
  assert.match(app, /<ChartPage [^\n]*dataTabs=\{<ScreenAreaTabs area="data"/);
  assert.match(app, /<CollaborationPage [^\n]*renderTabs=\{\(badges\) => <ScreenAreaTabs area="data"[^\n]*badges=\{badges\}/);

  const accounting = source('src/features/accounting/AccountingPage.jsx');
  assert.doesNotMatch(accounting, /\['worklist',/);
  assert.match(accounting, /export function JournalWorklistPanel/);
  const worklist = source('src/features/accounting/WorklistPage.jsx');
  assert.match(worklist, /<ApprovalRequestsPanel /);
  assert.match(worklist, /<JournalWorklistPanel /);

  const review = source('src/features/review/ReviewQueuePage.jsx');
  assert.match(review, /const policyView = section === 'policy';/);
  assert.match(review, /id="automation-policy"/);

  const chart = source('src/features/chart/ChartPage.jsx');
  assert.match(chart, /\.\.\.\(dataTabs \? \[\] : \[\['import', 'ورود از اکسل'\], \['parsian', 'بکاپ پارسیان'\]\]\)/);
  assert.match(chart, /\{inData \? dataTabs : <nav/);

  const tools = source('src/features/ledger/ToolsPanel.jsx');
  assert.doesNotMatch(tools, /export function ToolsPanel/);
  for (const name of ['AskLedgerPanel', 'ReceiptsPanel', 'CashClosePanel']) assert.match(tools, new RegExp(`export function ${name}\\(`));
  const ledger = source('src/features/ledger/LedgerPage.jsx');
  assert.match(ledger, /<ReceiptsPanel /);
  assert.match(ledger, /business && <CashClosePanel /);
  assert.doesNotMatch(ledger, /tab === 'tools'/);
  assert.match(source('src/features/reports/ReportPage.jsx'), /<AskLedgerPanel notify=\{notify\} \/>/);
});
