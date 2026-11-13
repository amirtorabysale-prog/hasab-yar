/**
 * درخت منو — هر صفحه یک مقصد؛ جزئیات هر صفحه بالای خود صفحه.
 *
 * درخواست مالک محصول (مهر ۱۴۰۵): «هر بخشی که توی نوار اصلی صفحه ذکر شده نیازی
 * نیست توی نوار سمت راستی سایت ذکر بشه؛ فقط باعث گیج شدن کاربر می‌شود.» پس هر
 * گروه منو فقط یک مقصد دارد: دفتر مالی، دفتر اسناد، کدینگ و تنظیمات هرکدام
 * نوار زبانهٔ خودشان را بالای صفحه دارند و کاربر از همان‌جا بین بخش‌ها می‌رود.
 *
 * آبان ۱۴۰۵ — «دفتر مالی» با ده زبانه پنج موضوع را قاطی کرده بود (پول، بانک، اشخاص،
 * خرید و فروش، ابزار). حالا سه مقصد است، هر کدام با زبانه‌های خودش:
 * «خزانه و بانک»، «اشخاص» و «خرید، فروش و انبار» (`LEDGER_AREAS`). صفحه و مجوز همان
 * `ledger` است و نشانی‌های قدیمی (`#/ledger/…`) سر جایشان‌اند. «پیامک بانکی» و
 * «تنخواه‌گردان» دیگر گزینهٔ منو نیستند: از زبانه‌های «تطبیق بانک» و «بانک‌ها و صندوق»
 * باز می‌شوند و با جست‌وجوی منو هم پیدا می‌شوند (`search`).
 *
 * آبان ۱۴۰۵، گام سوم: بخش‌هایی که صفحه‌شان یکی نیست ولی کارشان یکی است زیر یک نوار
 * زبانه آمده‌اند (`SCREEN_AREAS`): «صف حسابدار» (صف بررسی، کارتابل اسناد، تنظیم صف) و
 * «ورود و تحویل داده» (بکاپ پارسیان، ورود از اکسل، تحویل، سؤال و پاسخ). هر زبانه همان
 * صفحه و مجوز خودش را دارد و فقط وقتی دیده می‌شود که کاربر آن صفحه را داشته باشد.
 * DNA مالی گروه خودش را نگه داشته: خواستهٔ صریح مالک محصول (۲۹ مهر ۱۴۰۵) با نماد متحرک.
 *
 * ادغام‌های پیشین:
 * - کارت‌ها و تطبیق بانک زبانهٔ همان دفتر مالی‌اند. تعریف و ویرایش صندوق و بانک هم در «کارت حساب» همان
 *   دفتر است (آبان ۱۴۰۵)؛ نسخهٔ دومش در تنظیمات برداشته شد.
 * - «حسابداری و اسناد» یک گزینه است؛ اسناد، ثبت سند، کارتابل، حقوق و دوره مالی
 *   زبانه‌های بالای همان صفحه‌اند. تراز آزمایشی فقط در «گزارش‌های حسابداری» است.
 * - «صف حسابدار» بخش جداگانهٔ خودش را دارد و «قانون ثبت خودکار» از ناوبری
 *   بیرون است — پنلش همان‌جا داخل صف حسابدار هست.
 *
 * داده است، نه منطق دسترسی: هر برگ فقط وقتی دیده می‌شود که صفحه‌اش در فهرست
 * صفحه‌های مجاز سرور باشد (`access.screens`). مرز واقعی همچنان در سرور است.
 */

/**
 * `screen` شناسهٔ صفحه در `shared/experience.js` است و `section` زبانه یا بخش
 * داخل همان صفحه. `ledgerTab` می‌گوید این برگ به کدام زبانهٔ دفتر مالی نیاز دارد
 * تا در پروندهٔ شخصی، زبانه‌ای که وجود ندارد در منو نیاید.
 */
export const MENU = Object.freeze([
  {
    id: 'desk', label: 'میز کار', icon: 'home', items: [
      { label: 'امروز و ثبت گفتاری', screen: 'today', keywords: 'ثبت سریع صدا خلاصه روز داشبورد' },
      { label: 'میز کار دفترها', screen: 'firm', keywords: 'کارتابل وضعیت دفتر مشتری' },
    ],
  },
  {
    id: 'treasury', label: 'خزانه و بانک', icon: 'landmark',
    items: [
      { label: 'خزانه و بانک', screen: 'ledger', section: 'transactions', ledgerTab: 'transactions', area: 'treasury', also: ['bank-sms', 'petty-cash'],
        keywords: 'دریافت پرداخت تراکنش دفتر مالی کارت بانک صندوق تعریف صندوق و بانک حساب تازه خزانه' },
    ],
    search: [
      { label: 'بانک‌ها و صندوق', screen: 'ledger', section: 'cards-banks', ledgerTab: 'counterparties', keywords: 'کارت حساب بانک صندوق تعریف بانک حساب تازه موجودی' },
      { label: 'چک‌ها', screen: 'ledger', section: 'cheques', ledgerTab: 'cheques', keywords: 'چک ضمانت سررسید وصول برگشتی واگذاری' },
      { label: 'تطبیق بانک', screen: 'ledger', section: 'reconciliation', ledgerTab: 'reconciliation', keywords: 'مغایرت صورت حساب بانک csv' },
      { label: 'پیامک بانکی', screen: 'bank-sms', keywords: 'پیامک اس ام اس sms بانک برداشت واریز مانده تطبیق' },
      { label: 'تنخواه‌گردان', screen: 'petty-cash', keywords: 'تنخواه شارژ دارنده سقف پرداخت' },
      { label: 'ثبت دوره‌ای', screen: 'ledger', section: 'recurring', ledgerTab: 'recurring', keywords: 'دوره ای حقوق اجاره قسط ثابت' },
      { label: 'ورود هوشمند رسید', screen: 'ledger', section: 'transactions', ledgerTab: 'transactions', keywords: 'رسید عکس ocr صندوق رسیدها' },
      { label: 'بستن صندوق امروز', screen: 'ledger', section: 'cards-banks', ledgerTab: 'counterparties', keywords: 'بستن صندوق شمارش اختلاف' },
    ],
  },
  {
    id: 'persons', label: 'اشخاص', icon: 'contact',
    items: [
      { label: 'اشخاص', screen: 'ledger', section: 'cards-people', ledgerTab: 'counterparties', area: 'persons',
        keywords: 'شخص شرکت مشتری تأمین کننده طرف حساب کارت حساب اشخاص' },
    ],
    search: [
      { label: 'طلب و بدهی', screen: 'ledger', section: 'obligations', ledgerTab: 'obligations', keywords: 'طلب بدهی بدهکار بستانکار قسط سررسید تسویه' },
      { label: 'پیش‌پرداخت و پیش‌دریافت', screen: 'ledger', section: 'timing', ledgerTab: 'timing', keywords: 'پیش پرداخت پیش دریافت قرارداد ماهانه' },
    ],
  },
  {
    id: 'trade', label: 'خرید، فروش و انبار', icon: 'box',
    items: [
      { label: 'خرید، فروش و انبار', screen: 'ledger', section: 'invoices', ledgerTab: 'invoices', area: 'trade',
        keywords: 'فاکتور خرید فروش صدور مالیات ارزش افزوده' },
    ],
    search: [
      { label: 'موجودی کالا', screen: 'ledger', section: 'inventory', ledgerTab: 'inventory', keywords: 'انبار موجودی کالا گروه دسته شمارش گردش' },
      { label: 'تولید', screen: 'ledger', section: 'production', ledgerTab: 'inventory', keywords: 'تولید فرمول ساخت بهای تمام شده مواد اولیه' },
    ],
  },
  {
    id: 'accounting', label: 'حسابداری و اسناد', icon: 'book', items: [
      { label: 'دفتر اسناد', screen: 'accounting', section: 'journals',
        keywords: 'سند دفتر روزنامه اسناد ثبت شده ثبت سند دستی حقوق و دستمزد دوره مالی بستن ماه' },
    ],
  },
  {
    id: 'review', label: 'صف حسابدار', icon: 'inbox', items: [
      { label: 'صف بررسی', screen: 'review', area: 'review',
        keywords: 'صف بررسی حسابدار تحلیل کن تایید رد برچسب موضوعی' },
    ],
    search: [
      { label: 'کارتابل اسناد', screen: 'accounting', section: 'worklist', keywords: 'کارتابل تأیید اسناد پیش نویس برگشت برای اصلاح درخواست تأیید' },
      { label: 'تنظیم صف', screen: 'review', section: 'policy', keywords: 'قانون ثبت خودکار موتور تصمیم شادو حد سرمایه ای خودکار آستانه' },
    ],
  },
  {
    id: 'base', label: 'کدینگ و اطلاعات پایه', icon: 'tree', items: [
      { label: 'درخت کدینگ', screen: 'chart', section: 'chart',
        keywords: 'کل معین سرفصل نگاشت حسابها تفصیلی مرکز هزینه کدینگ' },
    ],
  },
  {
    id: 'reports', label: 'گزارش‌ها', icon: 'chart', items: [
      { label: 'نقدینگی و روند', screen: 'report', keywords: 'گزارش نقدینگی دوام روند هزینه درآمد نمودار از دفترت بپرس پرسش' },
      { label: 'گزارش‌های حسابداری', screen: 'accounting-reports',
        keywords: 'تراز آزمایشی دو چهار شش هشت ستونی ترازنامه صورت سود و زیان جریان وجوه نقد حقوق مالکانه دفتر روزنامه دفتر کل معین تفصیلی کارت حساب بدهکاران بستانکاران گزارش سنی مرکز هزینه کنترل' },
      { label: 'گزارش پایلوت', screen: 'pilot', keywords: 'پایلوت کارکرد ارائه زمان صرفه جویی زمان سنج سرعت دقت آزمون دفتر' },
    ],
  },
  {
    id: 'data', label: 'ورود و تحویل داده', icon: 'exchange', items: [
      { label: 'تحویل به حسابدار', screen: 'collaboration', section: 'delivery', area: 'data',
        keywords: 'خروجی پارسیان انتقال بسته پایان ماه همکاری حسابدار' },
    ],
    search: [
      { label: 'بکاپ پارسیان', screen: 'chart', section: 'parsian', keywords: 'بکاپ پارسیان bak ورود دفتر' },
      { label: 'ورود از اکسل', screen: 'chart', section: 'import', keywords: 'اکسل ورود کدینگ تفصیلی طرف حساب ماندهٔ افتتاحیه' },
      { label: 'سؤال و پاسخ', screen: 'collaboration', section: 'questions', keywords: 'سوال پاسخ درخواست توضیح' },
    ],
  },
  {
    id: 'dna', label: 'DNA مالی', icon: 'dna', items: [
      { label: 'DNA مالی', screen: 'dna', keywords: 'dna دی ان ای اثر انگشت الگو رفتار پرونده پروفایل انضباط ثبت' },
    ],
  },
  {
    id: 'settings', label: 'تنظیمات', icon: 'settings', items: [
      { label: 'عمومی', screen: 'settings', section: 'general',
        keywords: 'تنظیمات عمومی نام کسب و کار صوت محدوده دفترها تیم دسترسی پشتیبان بازیابی حریم خصوصی امنیت رمز نشست یادگیری دسته کلمه' },
    ],
  },
]);

/**
 * سه بخش دفتر مالی و زبانه‌هایشان: [نشانی، نام، زبانه‌ای از `ledgerTabs` که نوع پرونده باید داشته باشد].
 * تنها منبع نام و ترتیب زبانه‌ها؛ صفحه، مسیر بالای صفحه و جست‌وجوی منو از همین می‌خوانند.
 */
export const LEDGER_AREAS = Object.freeze({
  treasury: Object.freeze({
    label: 'خزانه و بانک', description: 'پول نقد، بانک، صندوق، تنخواه و چک',
    tabs: Object.freeze([
      ['transactions', 'تراکنش‌ها', 'transactions'], ['cards-banks', 'بانک‌ها و صندوق', 'counterparties'], ['cheques', 'چک‌ها', 'cheques'],
      ['reconciliation', 'تطبیق بانک', 'reconciliation'], ['recurring', 'دوره‌ای', 'recurring'],
    ]),
  }),
  persons: Object.freeze({
    label: 'اشخاص', description: 'مشتری، تأمین‌کننده، پرسنل و شریک؛ طلب و بدهی و قراردادهای پیش‌پرداخت',
    tabs: Object.freeze([
      ['cards-people', 'اشخاص و شرکت‌ها', 'counterparties'], ['obligations', 'طلب و بدهی', 'obligations'], ['timing', 'پیش‌پرداخت و پیش‌دریافت', 'timing'],
    ]),
  }),
  trade: Object.freeze({
    label: 'خرید، فروش و انبار', description: 'فاکتور خرید و فروش، موجودی و تولید',
    tabs: Object.freeze([['invoices', 'فاکتور', 'invoices'], ['inventory', 'موجودی کالا', 'inventory'], ['production', 'تولید', 'inventory']]),
  }),
});

/**
 * نوار زبانه‌ای که زبانه‌هایش در صفحه‌های جدا هستند: [صفحه، بخش، نام]. هر زبانه با مجوز
 * صفحهٔ خودش دیده می‌شود؛ مثلاً «بکاپ پارسیان» کدینگ می‌خواهد (مدیر) و «تحویل» حسابدار.
 */
export const SCREEN_AREAS = Object.freeze({
  review: Object.freeze({
    label: 'صف حسابدار',
    tabs: Object.freeze([['review', '', 'صف بررسی'], ['accounting', 'worklist', 'کارتابل اسناد'], ['review', 'policy', 'تنظیم صف']]),
  }),
  data: Object.freeze({
    label: 'ورود و تحویل داده',
    tabs: Object.freeze([['chart', 'parsian', 'بکاپ پارسیان'], ['chart', 'import', 'ورود از اکسل'], ['collaboration', 'delivery', 'تحویل به حسابدار'], ['collaboration', 'questions', 'سؤال و پاسخ']]),
  }),
});

/** این صفحه و بخش زبانهٔ کدام نوار چندصفحه‌ای است، و کدام زبانه‌اش. */
export function screenAreaOf(screen, section = '') {
  if (screen === 'review') return { area: 'review', tab: section === 'policy' ? 'review/policy' : 'review/' };
  if (screen === 'accounting' && section === 'worklist') return { area: 'review', tab: 'accounting/worklist' };
  if (screen === 'chart' && ['parsian', 'import'].includes(section)) return { area: 'data', tab: `chart/${section}` };
  if (screen === 'collaboration') return { area: 'data', tab: `collaboration/${section === 'questions' ? 'questions' : 'delivery'}` };
  return null;
}

/** زبانه‌های یک نوار چندصفحه‌ای که این کاربر صفحه‌شان را دارد: [کلید، صفحه، بخش، نام]. */
export function screenAreaTabs(area, allowedIds = []) {
  const allowed = new Set(allowedIds);
  return (SCREEN_AREAS[area]?.tabs || []).filter(([screen]) => allowed.has(screen)).map(([screen, section, label]) => [`${screen}/${section}`, screen, section, label]);
}

/** نشانی‌هایی که زبانهٔ خودشان نیستند: نشانی قدیمی «کارت حساب» و بخش صندوق همان زبانه. */
const LEDGER_ALIASES = Object.freeze({ '': 'transactions', counterparties: 'cards-banks', 'cards-cash': 'cards-banks' });

/**
 * بخشِ نشانی در دفتر مالی کجاست: کدام بخش (`area`)، کدام زبانه (`tab`) و کدام دستهٔ کارت
 * حساب (`card`). بخش ناشناخته به اولین زبانهٔ خزانه برمی‌گردد.
 */
export function ledgerLocation(section = '') {
  const tab = LEDGER_ALIASES[section] ?? section;
  const card = { 'cards-banks': 'banks', 'cards-cash': 'cash', 'cards-people': 'people' }[section] || (tab === 'cards-banks' ? 'banks' : '');
  for (const [area, { tabs }] of Object.entries(LEDGER_AREAS)) if (tabs.some(([id]) => id === tab)) return { area, tab, card };
  return { area: 'treasury', tab: 'transactions', card: '' };
}

/** در پروندهٔ شخصی دو زبانهٔ دفتر مالی نام دیگری دارند. */
const PERSONAL_LEDGER_LABELS = Object.freeze({ transactions: 'ثبت‌ها', obligations: 'قسط و بدهی' });

/** زبانه‌های یک بخش برای همین نوع پرونده، با نام درست: [نشانی، نام]. */
export function ledgerAreaTabs(area, { ledgerTabs = null, profileType = 'business' } = {}) {
  return (LEDGER_AREAS[area]?.tabs || []).filter(([, , needs]) => !ledgerTabs || ledgerTabs.includes(needs))
    .map(([id, label]) => [id, (profileType === 'personal' && PERSONAL_LEDGER_LABELS[id]) || label]);
}

/** زبانه‌های دفتر مالی که نشانی‌های قدیمی (`#/ledger/…`) به آن‌ها می‌روند. */
export const LEDGER_SECTIONS = Object.freeze({
  transactions: 'transactions', obligations: 'obligations', cheques: 'cheques', timing: 'timing', invoices: 'invoices', reconciliation: 'reconciliation',
  recurring: 'recurring', inventory: 'inventory', production: 'production', tools: 'tools', counterparties: 'counterparties',
  'cards-banks': 'counterparties', 'cards-cash': 'counterparties', 'cards-people': 'counterparties',
});

/** بخش کارت حساب که نشانی قدیمی باز می‌کند. */
export const CARD_SECTIONS = Object.freeze({ 'cards-banks': 'banks', 'cards-cash': 'cash', 'cards-people': 'people' });

/** بخش‌های صفحهٔ تنظیمات، به ترتیب زبانه‌ها. */
export const SETTINGS_SECTIONS = Object.freeze([
  ['general', 'عمومی'], ['team', 'دفترها و تیم'],
  ['backup', 'پشتیبان'], ['privacy', 'حریم خصوصی'], ['security', 'امنیت و ورود'], ['learning', 'یادگیری‌ها'],
]);

/** زبانه‌های تنظیمات که فقط مدیر سامانه می‌بیند؛ در منو برگی ندارند. */
export const ADMIN_SETTINGS_SECTIONS = Object.freeze([
  ['problem-reports', 'گزارش‌های کاربران'], ['site-sections', 'بخش‌های سایت'], ['security-log', 'رویدادهای امنیتی'],
]);

/**
 * نام زبانه‌های بالای هر صفحه، برای مسیر بالای صفحه و «گزارش مشکل». بی‌این، مسیر همیشه
 * نام برگ منو را می‌گفت: کاربر در «پشتیبان» بود و بالای صفحه «تنظیمات › عمومی» می‌دید.
 * آزمون `menu-tree` نگه می‌دارد که هر نام همان نامی باشد که خود صفحه روی زبانه نوشته.
 */
export const SECTION_LABELS = Object.freeze({
  ledger: Object.freeze({
    ...Object.fromEntries(Object.values(LEDGER_AREAS).flatMap(({ tabs }) => tabs.map(([id, label]) => [id, label]))),
    '': 'تراکنش‌ها', counterparties: 'بانک‌ها و صندوق', 'cards-cash': 'بانک‌ها و صندوق',
  }),
  // این دو صفحهٔ جدا از زبانه‌های خزانه باز می‌شوند و برگ منو ندارند.
  'bank-sms': Object.freeze({ '': 'پیامک بانکی' }),
  'petty-cash': Object.freeze({ '': 'تنخواه‌گردان', new: 'تنخواه‌گردان' }),
  accounting: Object.freeze({ journals: 'اسناد ثبت‌شده', entry: 'ثبت سند', worklist: 'کارتابل اسناد', payroll: 'حقوق و دستمزد', period: 'دوره مالی' }),
  chart: Object.freeze({ mapping: 'نگاشت حساب‌ها', chart: 'درخت کدینگ', dimensions: 'تفصیلی و مرکز هزینه', import: 'ورود از اکسل', parsian: 'بکاپ پارسیان' }),
  review: Object.freeze({ '': 'صف بررسی', policy: 'تنظیم صف' }),
  collaboration: Object.freeze({ delivery: 'تحویل به حسابدار', questions: 'سؤال و پاسخ' }),
  settings: Object.freeze(Object.fromEntries([...SETTINGS_SECTIONS, ...ADMIN_SETTINGS_SECTIONS])),
});
/** نام زبانهٔ فعلی، یا تهی اگر صفحه زبانه ندارد یا بخش ناشناخته است. */
export function sectionLabel(screen, section = '', { profileType = 'business' } = {}) {
  if (screen === 'ledger' && profileType === 'personal' && PERSONAL_LEDGER_LABELS[section]) return PERSONAL_LEDGER_LABELS[section];
  return SECTION_LABELS[screen]?.[section] || '';
}

/** بخش‌هایی از تنظیمات که مجوز صفحهٔ دیگری لازم دارند. */
export const SETTINGS_REQUIRES = Object.freeze({ learning: 'learning' });

/**
 * منوی همین کاربر: فقط برگ‌هایی که صفحه‌شان مجاز است، و در دفتر مالی فقط
 * زبانه‌هایی که نوع پرونده دارد. گروه خالی حذف می‌شود.
 */
export function visibleMenu(screens = [], { ledgerTabs = null } = {}) {
  const allowed = new Map(screens.map((item) => [item.id, item]));
  const seen = (item) => allowed.has(item.screen) && (!item.requires || allowed.has(item.requires))
    && (!item.ledgerTab || !ledgerTabs || ledgerTabs.includes(item.ledgerTab));
  return MENU.map((group) => ({ ...group, items: group.items.filter(seen), search: (group.search || []).filter(seen) }))
    .filter((group) => group.items.length);
}

/**
 * برگ متناظر با صفحه و بخش فعلی، برای مسیر بالای صفحه و پررنگ‌کردن منو.
 *
 * بخشی که برگ ندارد (مثلاً زبانهٔ «طلب و بدهی» دفتر مالی که در منو تکرار نشده)
 * به برگ همان صفحه برمی‌گردد؛ نام زبانه بالای خود صفحه دیده می‌شود.
 */
export function findMenuItem(groups, screen, section = '') {
  let fallback = null;
  let inArea = null;
  let parent = null;
  const area = screen === 'ledger' ? ledgerLocation(section).area : (screenAreaOf(screen, section)?.area || '');
  for (const group of groups) {
    for (const item of group.items) {
      // زبانه‌ای از نوار چندصفحه‌ای که در صفحهٔ دیگری است (کارتابل اسناد زیر صف حسابدار).
      if (area && item.area === area && item.screen !== screen && !inArea) inArea = { group, item };
      // صفحه‌ای که برگ ندارد ولی از زبانه‌های این برگ باز می‌شود (پیامک بانکی، تنخواه‌گردان).
      if (item.screen !== screen) { if (!parent && item.also?.includes(screen)) parent = { group, item }; continue; }
      if ((item.section || '') === (section || '')) return { group, item };
      // دفتر مالی سه برگ دارد؛ زبانه به برگِ بخش خودش برمی‌گردد، نه به اولین برگ.
      if (!inArea && area && item.area === area) inArea = { group, item };
      if (!fallback) fallback = { group, item };
    }
  }
  return inArea || fallback || parent;
}

const normalize = (value) => String(value || '')
  .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[‌‏‎]/g, ' ')
  .replace(/[ًٌٍَُِّْٔ]/g, '').replace(/ۀ/g, 'ه').replace(/أ|إ|آ/g, 'ا')
  .replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * جست‌وجو در منو: هر واژهٔ پرسش باید در نام برگ، نام گروه یا واژه‌های هم‌معنا
 * باشد. «چک» زبانهٔ چک‌ها را پیدا می‌کند و «پارسیان» تحویل به حسابدار را؛ «قانون
 * ثبت خودکار» هم به صف حسابدار می‌رسد.
 */
export function searchMenu(groups, query) {
  const words = normalize(query).split(' ').filter(Boolean);
  if (!words.length) return [];
  const results = [];
  for (const group of groups) {
    // میان‌بُرها (`search`) زبانه‌هایی‌اند که برگ منو ندارند ولی باید با جست‌وجو مستقیم باز شوند.
    for (const item of [...group.items, ...(group.search || [])]) {
      const haystack = normalize(`${item.label} ${group.label} ${item.keywords || ''}`);
      if (words.every((word) => haystack.includes(word))) results.push({ group, item });
    }
  }
  // نام خودِ برگ بر واژهٔ هم‌معنا مقدم است.
  return results.sort((a, b) => Number(!normalize(a.item.label).includes(words[0])) - Number(!normalize(b.item.label).includes(words[0])));
}
