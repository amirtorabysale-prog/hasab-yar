import { normalizePersian } from './normalize.js';
import { detectBank } from './banks.js';

/**
 * جنس یا فاکتوری که بی‌هیچ حرفی از پول جابه‌جا شده — خرید یا فروشِ نسیه.
 *
 * آزمون زندهٔ ۱۲ آبان ۱۴۰۵:
 *   A018 «فاکتور خرید ۲۸۱ میلیون و ۲۰۰ از پلیمر آریا ایران رسید، شامل ارزش افزوده»
 *        پرداخت ثبت شد و «پول از کدام حساب رفت؟» پرسید.
 *   A021 «پودرهای صنعتی آریا ۱۲۱ میلیون جنس فرستاد با ارزش افزوده ۱۲ و ۱۰۰»
 *        «دریافت» پول خوانده شد.
 * در هر دو هیچ پولی از حساب شرکت جابه‌جا نشده؛ آنچه رسیده جنس و سندِ فروشنده است،
 * و رویدادِ امروز بدهی به اوست. آینه‌اش «جنس برای X فرستادیم» و «فاکتور فروش زدیم»
 * طلب از مشتری است.
 *
 * «قبض اومده» عمداً بیرون است: قبض را اغلب همان لحظه می‌پردازند و حدسِ بدهی
 * ماندهٔ بانک را غلط می‌کند (`accrualSpeech.js`). فاکتورِ فروشنده و جنسِ رسیده
 * این ابهام را ندارند — پرداخت، اگر شده، رویدادِ جدایی است که گفته می‌شود.
 *
 * هر نشانهٔ پول — فعل پرداخت و دریافت، نقد، کارت، چک، حساب یا نام بانک — یا
 * هر نشانهٔ «هنوز نشده» (سفارش، پیش‌فاکتور، قرار)، برگشت و امانی، و «بابت»
 * (تحویل در برابر پیش‌پرداخت یا سندِ قبلی) مسیر را می‌بندد.
 *
 * برمی‌گرداند: { direction: 'in' | 'out', via: 'goods' | 'invoice' } یا null.
 *   in   جنس یا فاکتور خرید به ما رسید — خرید نسیه، بدهی
 *   out  جنس یا فاکتور فروش از ما رفت — فروش نسیه، طلب
 */
const NB = '(?![آ-ی])';
const GOODS = '(?<![آ-ی])(?:جنس|اجناس|کالا|بار|محموله|مواد)(?:ها|ای)?(?:ش|شو|و|رو|را)?';
// سوم‌شخص: فروشنده فرستاد/آورد/تحویل داد؛ یا جنس رسید/اومد.
const GOODS_IN = new RegExp(`${GOODS}(?:\\s+\\S+){0,3}?\\s*(?:فرستاد|فرستادن|فرستادند|فرستاده|آورد|اورد|آوردن|اوردن|آوردند|تحویل\\s*(?:داد|دادن|دادند|داده)|رسید|رسیده|اومد|اومده|آمد|آمده)${NB}`);
// اول‌شخص: جنس را فرستادیم/تحویل دادیم/بار زدیم.
const GOODS_OUT = new RegExp(`${GOODS}(?:\\s+\\S+){0,4}?\\s*(?:فرستادیم|فرستادم|ارسال\\s*(?:کردیم|کردم|شد)|تحویل\\s*(?:دادیم|دادم)|زدیم)${NB}`);
const PURCHASE_INVOICE_IN = new RegExp(`(?<!پیش\\s*)فاکتور(?:\\s*خرید)?(?:ش)?[^.،؛!؟]{0,60}?(?:رسید|رسیده|اومد|اومده|آمد|آمده|دستمون\\s*رسید|گرفتیم|فرستاد|فرستادن)${NB}`);
const SALES_INVOICE_OUT = new RegExp(`(?<!پیش\\s*)فاکتور(?:\\s*فروش)?(?:ش)?[^.،؛!؟]{0,60}?(?:زدیم|زدم|صادر\\s*(?:کردیم|کردم|شد|شده)|فرستادیم|فرستادم)${NB}`);
// «از X ۴۰۰ میلیون مواد خریدیم …، نسیه» (A017) و «به X … فروختیم نسیه»: معاملهٔ انجام‌شده
// که خودِ گوینده نسیه‌بودنش را گفته. مسیر بی‌AI آن را به صف حسابدار می‌فرستاد.
const CREDIT = /(?<![آ-ی])نسیه(?![آ-ی])/;
const CREDIT_IN = /(?<![آ-ی])(?:خریدیم|خریدم|خرید\s*کردیم|خرید\s*کردم)(?![آ-ی])/;
const CREDIT_OUT = /(?<![آ-ی])(?:فروختیم|فروختم|فروش\s*رفت)(?![آ-ی])/;
const PHRASES = [GOODS_IN, GOODS_OUT, PURCHASE_INVOICE_IN, SALES_INVOICE_OUT].map((item) => new RegExp(item.source, 'g'));

const MONEY = /پرداخت|واریز|تسویه|حواله|کارت|(?<![آ-ی])چک|نقد|صندوق|(?<![آ-ی])حساب(?![آ-ی])|پول|بیعانه|علی[\s‌]*الحساب|(?<![آ-ی])(?:دادیم|دادم|گرفتیم|گرفتم|ریختیم|ریختم|ریخت|ریختن|زدیم|زدم|کشیدیم|کشیدم)(?![آ-ی])/;
const NOT_DONE = /سفارش|پیش\s*فاکتور|قرار\s*(?:است|بود|شد)|قراره|(?<![آ-ی])اگر?(?:ه)?(?![آ-ی])|می[\s‌]*(?:فرست|آر|ار|رس)|بفرست|بیار|هنوز|نرسید|نیومد|نیامد|نفرستاد/;
const OTHER_NATURE = /برگشت|مرجوع|امانی|امانت|(?<![آ-ی])بابت(?![آ-ی])|پیش\s*(?:پرداخت|دریافت)|ضایعات|نمونه|رایگان|هدیه/;

/**
 * جمله از پول حرفی زده؟ («دادیم»، «واریز»، «نقد»، «از ملت»، «نسیه»…)
 * نام‌های طرف (`names`) پیش از جست‌وجوی بانک کنار می‌روند: «هومان تجارت» بانک نیست.
 */
export function mentionsSettlement(input, names = []) {
  let text = normalizePersian(String(input || ''));
  for (const name of names) if (name) text = text.split(normalizePersian(name)).join(' ');
  return saysMoney(text) || Boolean(detectBank(text));
}

/** یک واژه یا عبارت خودش از پول یا نسیه می‌گوید — بی‌جست‌وجوی نامِ بانک. */
export function saysMoney(input) {
  const text = normalizePersian(String(input || ''));
  return MONEY.test(text) || CREDIT.test(text) || /(?<![آ-ی])(?:نقدی|طلب|طلبش|بدهی|بستانکار|بدهکار|تنخواه|جیب|جیبش)(?![آ-ی])/.test(text);
}

export function readDelivery(input) {
  const text = normalizePersian(String(input || ''));
  if (!text || NOT_DONE.test(text) || OTHER_NATURE.test(text)) return null;
  const purchaseWord = /فاکتور\s*خرید|خرید/.test(text);
  const salesWord = /فاکتور\s*فروش(?!نده)/.test(text);
  let found = null;
  if (PURCHASE_INVOICE_IN.test(text) && !salesWord && !SALES_INVOICE_OUT.test(text)) found = { direction: 'in', via: 'invoice' };
  else if (SALES_INVOICE_OUT.test(text) && !purchaseWord) found = { direction: 'out', via: 'invoice' };
  else if (GOODS_OUT.test(text) && !purchaseWord) found = { direction: 'out', via: 'goods' };
  else if (GOODS_IN.test(text) && !salesWord) found = { direction: 'in', via: 'goods' };
  else if (CREDIT.test(text) && CREDIT_IN.test(text) !== CREDIT_OUT.test(text)) found = { direction: CREDIT_IN.test(text) ? 'in' : 'out', via: 'credit' };
  if (!found) return null;
  // فعل‌های خودِ تحویل («تحویل دادیم»، «فاکتور زدیم») پول نیستند؛ پیش از سنجیدنِ پول کنار می‌روند.
  const rest = PHRASES.reduce((value, pattern) => value.replace(pattern, ' '), text);
  if (MONEY.test(rest) || detectBank(rest)) return null;
  return { ...found, name: deliveryParty(text) };
}

// واژه‌هایی که نام طرف نیستند: مبلغ، واحد، کالا، فعل و حرف اضافه.
const NOT_NAME = /^(?:[\d۰-۹٬,.]+|و|میلیون|میلیارد|هزار|تومان|تومن|ریال|صد|جنس|اجناس|کالا|بار|محموله|مواد|فاکتور|خرید|فروش|رو|را|از|برای|به|با|شامل|ارزش|افزوده|مالیات|درصد|امروز|دیروز|دیگه|هم|یه|یک)$/;
const TITLE = /^(?:آقای|اقای|آقا|اقا|خانم|خانوم|شرکت|جناب)$/;
const PARTY_PATTERNS = [
  /(?:^|\s)از\s+(.+?)\s+(?:رسید|رسیده|اومد|اومده|آمد|آمده|گرفتیم)(?![آ-ی])/,
  /(?:^|\s)(?:برای|به)\s+(.+?)\s+(?:فرستادیم|فرستادم|ارسال|تحویل|صادر|زدیم|زدم)(?![آ-ی])/,
  /(?:^|\s)(?:از|به|برای)\s+(.+?)\s+(?:[\d۰-۹]|یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده|صد|بیست|سی|چهل|پنجاه|شصت|هفتاد|هشتاد|نود)/,
  /(?:^|\s)(?:جنس|اجناس|کالا|بار|محموله|مواد)(?:ها)?\s+(.+?)\s+(?:رسید|رسیده|اومد|اومده|آمد|آمده|رو|را)(?![آ-ی])/,
  /^(.+?)\s+(?:[\d۰-۹]|یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده|صد|بیست|سی|چهل|پنجاه|شصت|هفتاد|هشتاد|نود)/,
];
/** نامِ طرف از همان جملهٔ تحویل؛ نامِ ناپیدا null است و کارت آن را می‌پرسد. */
function deliveryParty(text) {
  for (const pattern of PARTY_PATTERNS) {
    const words = (text.match(pattern)?.[1] || '').split(/\s+/).filter(Boolean);
    while (words.length && TITLE.test(words[0])) words.shift();
    // فقط واژه‌های پیش از نخستین واژهٔ غیرنام: «پلیمر آریا ایران ۲۸۱ میلیون» → «پلیمر آریا ایران».
    const cut = words.findIndex((word) => NOT_NAME.test(word));
    const name = (cut === -1 ? words : words.slice(0, cut)).join(' ').trim();
    if (name && name.split(' ').length <= 5) return name;
  }
  return null;
}
