import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LEDGER_AREAS, LEDGER_SECTIONS, findMenuItem, ledgerAreaTabs, ledgerLocation, searchMenu, sectionLabel, visibleMenu } from '../src/app/menu.js';
import { SCREENS, screensFor } from '../shared/experience.js';
import { profileDefinition } from '../shared/product.js';

/**
 * «دفتر مالی» سه مقصد شد (آبان ۱۴۰۵): خزانه و بانک، اشخاص، خرید و فروش و انبار.
 *
 * خانواده: هر راهی که کاربر به یک زبانهٔ دفتر مالی می‌رسد باید همان بخش و همان زبانه را
 * باز کند — برگ منو، نشانی قدیمی، نشانی تازه، جست‌وجوی منو، مسیر بالای صفحه، و دو صفحه‌ای
 * که از دل زبانه‌ها باز می‌شوند (پیامک بانکی، تنخواه‌گردان). نوع پرونده (کسب‌وکار، شخصی) و
 * محیط (ساده، حرفه‌ای) هم عضو خانواده‌اند.
 */
const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const business = profileDefinition('business').ledgerTabs;
const personal = profileDefinition('personal').ledgerTabs;
const all = visibleMenu(SCREENS.filter((screen) => !screen.hidden), { ledgerTabs: business });

test('هر زبانهٔ قدیمی دفتر مالی در دقیقاً یکی از سه بخش است', () => {
  const placed = Object.values(LEDGER_AREAS).flatMap(({ tabs }) => tabs.map(([id]) => id));
  assert.equal(new Set(placed).size, placed.length, 'زبانه‌ای در دو بخش آمده');
  // هر نشانی قدیمی (`#/ledger/…`) به زبانه‌ای واقعی می‌رسد.
  for (const old of Object.keys(LEDGER_SECTIONS)) {
    const here = ledgerLocation(old);
    assert.ok(LEDGER_AREAS[here.area].tabs.some(([id]) => id === here.tab), `نشانی ${old} به زبانه‌ای نمی‌رسد`);
  }
  // هر زبانه‌ای که نوع پرونده دارد، جایی هست — جز «accounting» که از پیش زبانه‌ای در صفحه نداشت و
  // «tools» که از آبان ۱۴۰۵ زبانه نیست (رسید در تراکنش‌ها، پرسش در گزارش، بستن صندوق در بانک‌ها و صندوق).
  const needs = new Set(Object.values(LEDGER_AREAS).flatMap(({ tabs }) => tabs.map(([, , need]) => need)));
  for (const tab of business) if (!['accounting', 'tools'].includes(tab)) assert.ok(needs.has(tab), `زبانهٔ ${tab} در هیچ بخشی نیست`);
  // هیچ بخشی بیش از شش زبانه ندارد (دفتر مالی ده تا داشت).
  for (const [area, { tabs }] of Object.entries(LEDGER_AREAS)) assert.ok(tabs.length <= 6, `${area}: ${tabs.length} زبانه`);
});

test('نشانی → بخش، زبانه و دستهٔ کارت حساب', () => {
  const cases = [
    ['', 'treasury', 'transactions', ''], ['transactions', 'treasury', 'transactions', ''], ['cheques', 'treasury', 'cheques', ''],
    ['reconciliation', 'treasury', 'reconciliation', ''], ['recurring', 'treasury', 'recurring', ''],
    ['cards-banks', 'treasury', 'cards-banks', 'banks'], ['cards-cash', 'treasury', 'cards-banks', 'cash'],
    // نشانی قدیمیِ «کارت حساب» بی‌دسته: بانک‌ها، همان پیش‌فرض قبلی.
    ['counterparties', 'treasury', 'cards-banks', 'banks'],
    ['cards-people', 'persons', 'cards-people', 'people'], ['obligations', 'persons', 'obligations', ''], ['timing', 'persons', 'timing', ''],
    ['invoices', 'trade', 'invoices', ''], ['inventory', 'trade', 'inventory', ''], ['production', 'trade', 'production', ''],
    // منفی: بخش ناشناخته حدس زده نمی‌شود؛ اولین زبانهٔ خزانه.
    ['nope', 'treasury', 'transactions', ''], ['trial', 'treasury', 'transactions', ''], ['tools', 'treasury', 'transactions', ''],
  ];
  for (const [section, area, tab, card] of cases) assert.deepEqual(ledgerLocation(section), { area, tab, card }, `«${section}»`);
});

test('منو: هر زبانه به برگِ بخش خودش برمی‌گردد، نه به اولین برگ دفتر مالی', () => {
  const group = (screen, section) => findMenuItem(all, screen, section)?.group.id;
  for (const section of ['', 'transactions', 'cheques', 'cards-banks', 'cards-cash', 'counterparties', 'reconciliation', 'recurring']) assert.equal(group('ledger', section), 'treasury', section);
  for (const section of ['cards-people', 'obligations', 'timing']) assert.equal(group('ledger', section), 'persons', section);
  for (const section of ['invoices', 'inventory', 'production']) assert.equal(group('ledger', section), 'trade', section);
  // دو صفحه‌ای که برگ ندارند، زیر خزانه‌اند.
  assert.equal(group('bank-sms', ''), 'treasury');
  assert.equal(group('petty-cash', 'new'), 'treasury');
  // منفی: صفحه‌های دیگر دست نخورده‌اند.
  assert.equal(group('accounting', 'payroll'), 'accounting');
  assert.equal(group('review', ''), 'review');
  assert.equal(findMenuItem(all, 'nowhere', ''), null);
});

test('مسیر بالای صفحه نام زبانهٔ باز را می‌گوید', () => {
  assert.equal(sectionLabel('ledger', ''), 'تراکنش‌ها');
  assert.equal(sectionLabel('ledger', 'cards-cash'), 'بانک‌ها و صندوق');
  assert.equal(sectionLabel('ledger', 'counterparties'), 'بانک‌ها و صندوق');
  assert.equal(sectionLabel('ledger', 'cards-people'), 'اشخاص و شرکت‌ها');
  assert.equal(sectionLabel('ledger', 'inventory'), 'موجودی کالا');
  assert.equal(sectionLabel('ledger', 'production'), 'تولید');
  assert.equal(sectionLabel('bank-sms', ''), 'پیامک بانکی');
  assert.equal(sectionLabel('petty-cash', 'new'), 'تنخواه‌گردان');
  assert.equal(sectionLabel('ledger', 'transactions', { profileType: 'personal' }), 'ثبت‌ها');
});

test('نوع پرونده و محیط: فقط بخش‌ها و زبانه‌هایی که دارند', () => {
  // کسب‌وکار، حرفه‌ای: هر سه بخش.
  assert.deepEqual(all.filter((group) => group.items.some((item) => item.screen === 'ledger')).map((group) => group.id), ['treasury', 'persons', 'trade']);
  // شخصی: فاکتور و انبار ندارد، پس «خرید، فروش و انبار» در منو نیست.
  const simplePersonal = visibleMenu(screensFor({ role: 'owner', experience: 'simple', profileType: 'personal' }), { ledgerTabs: personal });
  assert.deepEqual(simplePersonal.filter((group) => group.items.some((item) => item.screen === 'ledger')).map((group) => group.id), ['treasury', 'persons']);
  assert.deepEqual(ledgerAreaTabs('treasury', { ledgerTabs: personal, profileType: 'personal' }).map(([id, label]) => `${id}:${label}`),
    ['transactions:ثبت‌ها', 'cards-banks:بانک‌ها و صندوق', 'cheques:چک‌ها', 'recurring:دوره‌ای']);
  assert.deepEqual(ledgerAreaTabs('persons', { ledgerTabs: personal, profileType: 'personal' }).map(([, label]) => label), ['اشخاص و شرکت‌ها', 'قسط و بدهی']);
  assert.deepEqual(ledgerAreaTabs('trade', { ledgerTabs: personal, profileType: 'personal' }), []);
  // شخصی تنخواه ندارد: نه در منو، نه در جست‌وجو.
  assert.deepEqual(searchMenu(simplePersonal, 'تنخواه').filter(({ item }) => item.screen === 'petty-cash'), []);
  // کسب‌وکارِ محیط ساده هر سه بخش را دارد، چون صفحه و مجوز همان `ledger` است.
  const simpleBusiness = visibleMenu(screensFor({ role: 'owner', experience: 'simple' }), { ledgerTabs: business });
  assert.deepEqual(simpleBusiness.filter((group) => group.items.some((item) => item.screen === 'ledger')).map((group) => group.id), ['treasury', 'persons', 'trade']);
});

test('جست‌وجوی منو زبانه را مستقیم باز می‌کند', () => {
  const first = (query) => { const { item } = searchMenu(all, query)[0]; return `${item.screen}/${item.section || ''}`; };
  assert.equal(first('چک'), 'ledger/cheques');
  assert.equal(first('طلب'), 'ledger/obligations');
  assert.equal(first('پیش پرداخت'), 'ledger/timing');
  assert.equal(first('موجودی'), 'ledger/inventory');
  assert.equal(first('تطبیق بانک'), 'ledger/reconciliation');
  assert.equal(first('پیامک'), 'bank-sms/');
  assert.equal(first('تنخواه'), 'petty-cash/');
  assert.equal(first('فاکتور'), 'ledger/invoices');
  assert.equal(first('تأمین کننده'), 'ledger/cards-people');
  // منفی: میان‌بُر برگ منو نمی‌شود.
  for (const group of all) for (const item of group.search || []) assert.ok(!group.items.includes(item));
  // منفی: کاربری که صفحه را ندارد، میان‌بُرش را هم ندارد.
  const noSms = visibleMenu(SCREENS.filter((screen) => !screen.hidden && screen.id !== 'bank-sms'), { ledgerTabs: business });
  assert.ok(!searchMenu(noSms, 'پیامک').some(({ item }) => item.screen === 'bank-sms'));
});

test('صفحه: بخش از نشانی می‌آید و دو صفحهٔ زیرِ خزانه نوار همان بخش را دارند', () => {
  const page = source('src/features/ledger/LedgerPage.jsx');
  assert.match(page, /ledgerLocation\(section\)/);
  assert.match(page, /sections=\{\['banks', 'cash'\]\}/, 'خزانه: فقط بانک و صندوق');
  assert.match(page, /sections=\{\['people'\]\}/, 'اشخاص: فقط اشخاص');
  assert.match(page, /canSee\('petty-cash'\)/);
  assert.match(page, /canSee\('bank-sms'\)/);
  const app = source('src/App.jsx');
  assert.match(app, /screen === 'bank-sms' && <LedgerAreaTabs standalone area="treasury" active="reconciliation"/);
  assert.match(app, /screen === 'petty-cash' && data\.settings\.profileType === 'business' && <LedgerAreaTabs standalone area="treasury" active="cards-banks"/);
  assert.match(app, /<LedgerPage [^\n]*section=\{section\}/);
  // منفی: کارت حساب بی `sections` هنوز هر سه دسته را دارد.
  assert.match(source('src/features/counterparty/AccountCardsPanel.jsx'), /sections \? SECTIONS\.filter/);
});
