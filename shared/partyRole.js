// نقش یک طرف حساب از کدینگ: پرسنل، شریک، یا هیچ‌کدام.
//
// سمت دریافتنی/پرداختنی به‌تنهایی نوع شخص را نمی‌گوید: تفصیلیِ زیر «حقوق پرداختنی»
// پرداختنی است، ولی تأمین‌کننده نیست، کارمند است. پارسیان این را در نام معین (و
// گاهی در خود نام تفصیلی، «… پرسنل») گفته است؛ همین‌جا خوانده می‌شود.
//
// مرزها:
//  - معین بیمه یا مالیاتِ حقوق (سازمان تأمین اجتماعی، اداره دارایی) پرسنل نیست.
//  - «حقوق صاحبان سهام» حقوق کارکنان نیست؛ سرمایه است و نشانهٔ شریک.
//  - شخصی که هم نشانهٔ پرسنل دارد هم شریک، نقشی نمی‌گیرد (شخص)؛ حدس زده نمی‌شود.

import { normalizePersian } from './normalize.js';

export const PARTY_ROLES = Object.freeze({ employee: 'پرسنل', partner: 'شریک' });

const NOT_A_PERSON = /ب[یي]مه|مال[یي]ات|تام[یي]ن\s*اجتماع[یي]|دارا[یي][یي]|صندوق\s*بازنشستگ[یي]/;
const PAYROLL_ACCOUNT = /حقوق\s*(?:و\s*)?(?:دستمزد|پرداخت(?:ن[یي])?|کارکنان|پرسنل|کارمندان)|دستمزد|پرسنل(?![آ-ی])|کارکنان|کارمندان|کارگران|مساعده|ع[یي]د[یي]|پاداش|سنوات/;
const PARTNER_ACCOUNT = /شرکا|شر[یي]ک|سهامدار|صاحبان\s*سهام|جار[یي]\s*(?:مد[یي]ر|اعضا)|مد[یي]رعامل|ه[یي]ئت\s*مد[یي]ره|ه[یي]ات\s*مد[یي]ره/;
// «کارگر» نشانه نیست: نام فروشگاه و خیابان است («ابزار صنعتی کارگر»، دفتر اتیه، آبان ۱۴۰۵).
const EMPLOYEE_NAME = /(?:^|\s)(?:پرسنل|کارمند)(?![آ-ی])/;
// نامی که خودش می‌گوید کسب‌وکار است، از روی واژه‌ای در نامش آدم نمی‌شود.
const BUSINESS_NAME = /^(?:شرکت|فروشگاه|ابزار|صنا[یي]ع|موسسه|مؤسسه|مغازه|کارخانه|کارگاه|تعاون[یي]|بازرگان[یي]|گروه|مرکز|نما[یي]ندگ[یي]|انبار|تجارت)(?![آ-ی])/;
const PARTNER_NAME = /(?:^|\s)(?:شر[یي]ک|سهامدار|مد[یي]رعامل)(?![آ-ی])/;

/** نقش یک حساب (کل یا معین) از نامش. */
export function accountPartyRole(name) {
  const text = normalizePersian(String(name || ''));
  if (!text || NOT_A_PERSON.test(text)) return '';
  if (PARTNER_ACCOUNT.test(text)) return 'partner';
  if (PAYROLL_ACCOUNT.test(text)) return 'employee';
  return '';
}

/**
 * نقش یک شخص از همهٔ تفصیلی‌هایش.
 * `charts`: [{ chartName, kolName }] — معین و کل هر گردش؛ `names`: نام‌های تفصیلی.
 */
export function partyRoleOf({ names = [], charts = [] } = {}) {
  const roles = new Set();
  for (const chart of charts) {
    // نام معین مقدم است؛ کل فقط وقتی خود معین چیزی نمی‌گوید («بستانکاران پرسنل» > «بدهی‌های جاری»).
    const role = accountPartyRole(chart.chartName) || (NOT_A_PERSON.test(normalizePersian(chart.chartName || '')) ? '' : accountPartyRole(chart.kolName));
    if (role) roles.add(role);
  }
  for (const name of names) {
    const text = normalizePersian(String(name || '')).trim();
    if (BUSINESS_NAME.test(text)) continue;
    if (EMPLOYEE_NAME.test(text)) roles.add('employee');
    if (PARTNER_NAME.test(text)) roles.add('partner');
  }
  return roles.size === 1 ? [...roles][0] : '';
}

// --- نوع: مشتری یا تأمین‌کننده --------------------------------------------------------
//
// سمت دریافتنی یا پرداختنی نوع را نمی‌گوید. زیر «سایر حساب‌ها و اسناد دریافتنی» ودیعهٔ اجارهٔ
// دفتر و سوله است (موجر، نه مشتری)؛ زیر «سایر حساب‌های پرداختنی» راننده، فروشگاه و درمانگاه
// است (نه تأمین‌کنندهٔ کالا). تا آبان ۱۴۰۵ ورود بکاپ هر دریافتنی را مشتری و هر پرداختنی را
// تأمین‌کننده می‌کرد؛ در دفتر اتیه ۲۴۴ نفر بی‌دلیل تأمین‌کننده و ودیعه‌ها مشتری شده بودند.
//
// فقط حسابِ «تجاری» نوع می‌دهد: مشتریان، دریافتنی تجاری، تأمین‌کنندگان، پرداختنی تجاری.
// بقیه «شخص» می‌ماند تا کاربر بگوید — حدس زده نمی‌شود.

const CUSTOMER_ACCOUNT = /مشتر[یي]ان|مشتر[یي](?![آ-ی])|خر[یي]داران|(?:دریافتن[یي]|دریافت[یي])(?:\s*ها)?\s*تجار[یي]|بدهکاران\s*تجار[یي]/;
const VENDOR_ACCOUNT = /تام[یي]ن\s*کنندگان|تأم[یي]ن\s*کنندگان|فروشندگان|(?:پرداختن[یي]|پرداخت[یي])(?:\s*ها)?\s*تجار[یي]|بستانکاران\s*تجار[یي]/;
// حسابی که خودش می‌گوید تجاری نیست؛ کلِ بالای آن هم دیگر چیزی نمی‌گوید.
const NOT_TRADE = /سا[یي]ر|ود[یي]عه|سپرده|ضمانت|پ[یي]ش\s*(?:پرداخت|دریافت)|عل[یي]\s*الحساب|تسه[یي]لات|وام/;

/** نوع یک حساب (کل یا معین) از نامش: 'customer'، 'vendor' یا خالی. */
export function accountPartyKind(name) {
  const text = normalizePersian(String(name || ''));
  if (!text || NOT_TRADE.test(text)) return '';
  if (CUSTOMER_ACCOUNT.test(text)) return 'customer';
  if (VENDOR_ACCOUNT.test(text)) return 'vendor';
  return '';
}

/**
 * نوع یک شخص از همهٔ تفصیلی‌هایش. `charts`: [{ chartName, kolName }].
 * معین مقدم است؛ کل فقط وقتی معین نه چیزی می‌گوید نه «سایر/ودیعه»ای است. دو نوع متفاوت
 * (هم مشتری هم تأمین‌کننده) یعنی «شخص»: کدام را بنویسیم حدس است.
 */
export function partyKindOf({ charts = [] } = {}) {
  const kinds = new Set();
  for (const chart of charts) {
    const moeen = normalizePersian(String(chart.chartName || ''));
    const kind = accountPartyKind(moeen) || (NOT_TRADE.test(moeen) ? '' : accountPartyKind(chart.kolName));
    if (kind) kinds.add(kind);
  }
  return kinds.size === 1 ? [...kinds][0] : '';
}
