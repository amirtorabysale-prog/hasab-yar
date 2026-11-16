import { normalizePersian } from './normalize.js';

/**
 * شناسنامهٔ بانک‌های ایران.
 *
 * چرا یک فهرست ثابت و نه متن آزاد: کاربر می‌گوید «از ملت دادم» ولی حسابش را
 * «جاری شرکت» اسم گذاشته. بدون هویت مشترک، این دو هیچ‌وقت به هم نمی‌رسند و هر
 * ثبت بانکی در صندوق می‌نشیند.
 *
 * دو ردهٔ نام:
 *
 * - `strong`: نامی که در فارسی روزمره تقریباً همیشه یعنی بانک — «پاسارگاد»،
 *   «رفاه»، «بلوبانک». این‌ها تنها هم که بیایند قابل اتکا هستند.
 * - `weak`: نامی که واژهٔ روزمره هم هست — «شهر»، «آینده»، «دی»، «ملی»، «سامان».
 *   «دی» اسم ماه است و «۱۰ دی پول دادم» هیچ ربطی به بانک ندارد. این‌ها فقط با
 *   نشانه‌ای مثل «بانک»، «کارت» یا «حساب» شناخته می‌شوند.
 *
 * همان درسی که یک بار با «دیگه»/«دی» گرفتیم: نام کوتاه بدون مرز و بدون نشانه،
 * بی‌صدا چیز دیگری را می‌بلعد.
 */
export const BANKS = Object.freeze([
  { id: 'melli', name: 'بانک ملی ایران', strong: [], weak: ['ملی', 'ملی ایران'] },
  { id: 'mellat', name: 'بانک ملت', strong: ['ملت'], weak: [] },
  { id: 'saderat', name: 'بانک صادرات ایران', strong: ['صادرات'], weak: [] },
  { id: 'tejarat', name: 'بانک تجارت', strong: ['تجارت'], weak: [] },
  { id: 'sepah', name: 'بانک سپه', strong: ['سپه'], weak: [] },
  { id: 'keshavarzi', name: 'بانک کشاورزی', strong: ['کشاورزی'], weak: [] },
  { id: 'maskan', name: 'بانک مسکن', strong: ['مسکن'], weak: [] },
  { id: 'refah', name: 'بانک رفاه کارگران', strong: ['رفاه', 'رفاه کارگران'], weak: [] },
  { id: 'post', name: 'پست بانک ایران', strong: ['پست بانک'], weak: [] },
  { id: 'sanat', name: 'بانک صنعت و معدن', strong: ['صنعت و معدن'], weak: [] },
  { id: 'tosee-saderat', name: 'بانک توسعه صادرات ایران', strong: ['توسعه صادرات'], weak: [] },
  { id: 'tosee-taavon', name: 'بانک توسعه تعاون', strong: ['توسعه تعاون'], weak: [] },
  { id: 'parsian', name: 'بانک پارسیان', strong: ['پارسیان'], weak: [] },
  { id: 'pasargad', name: 'بانک پاسارگاد', strong: ['پاسارگاد'], weak: [] },
  { id: 'saman', name: 'بانک سامان', strong: [], weak: ['سامان'] },
  { id: 'eghtesad-novin', name: 'بانک اقتصاد نوین', strong: ['اقتصاد نوین'], weak: [] },
  { id: 'karafarin', name: 'بانک کارآفرین', strong: ['کارآفرین', 'کار آفرین'], weak: [] },
  { id: 'sina', name: 'بانک سینا', strong: ['سینا'], weak: [] },
  { id: 'shahr', name: 'بانک شهر', strong: [], weak: ['شهر'] },
  { id: 'dey', name: 'بانک دی', strong: [], weak: ['دی'] },
  { id: 'saramad', name: 'بانک سرمایه', strong: [], weak: ['سرمایه'] },
  // «اينده»: نام حساب در بکاپ پارسیان بی‌«آ» و با «ي» عربی است (یکسان‌سازی «ي» را برمی‌دارد).
  { id: 'ayandeh', name: 'بانک آینده', strong: [], weak: ['آینده', 'اینده'] },
  { id: 'gardeshgari', name: 'بانک گردشگری', strong: ['گردشگری'], weak: [] },
  { id: 'iranzamin', name: 'بانک ایران زمین', strong: ['ایران زمین'], weak: [] },
  { id: 'khavarmianeh', name: 'بانک خاورمیانه', strong: ['خاورمیانه'], weak: [] },
  { id: 'resalat', name: 'بانک قرض الحسنه رسالت', strong: ['رسالت'], weak: [] },
  { id: 'mehr-iran', name: 'بانک قرض الحسنه مهر ایران', strong: ['مهر ایران'], weak: [] },
  { id: 'blu', name: 'بلوبانک', strong: ['بلوبانک', 'بلو بانک', 'blu'], weak: [] },
  { id: 'blubank-melal', name: 'مؤسسه اعتباری ملل', strong: ['ملل'], weak: [] },
  { id: 'noor', name: 'مؤسسه اعتباری نور', strong: [], weak: ['نور'] },
]);

/** نشانه‌هایی که یک واژهٔ روزمره را به نام بانک تبدیل می‌کنند. */
const MARKERS = ['بانک', 'کارت', 'حساب', 'شبا', 'سپرده'];

const BOUNDARY_BEFORE = '(?<![آ-یa-zA-Z0-9])';
const BOUNDARY_AFTER = '(?![آ-یa-zA-Z0-9])';

/**
 * الگوی یک نام.
 *
 * `\b` با حروف فارسی کار نمی‌کند، برای همین مرز دستی گذاشته شده — همان چیزی که
 * یک بار نبودش باعث شد «یک ماه دیگه» به «اول دی» تبدیل شود.
 */
function aliasPattern(alias, requireMarker) {
  const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  if (!requireMarker) return new RegExp(`${BOUNDARY_BEFORE}${escaped}${BOUNDARY_AFTER}`);
  // نشانه یا پیش از نام می‌آید («بانک دی») یا پس از آن («دی بانک»).
  const markers = MARKERS.join('|');
  return new RegExp(`${BOUNDARY_BEFORE}(?:(?:${markers})\\s+${escaped}|${escaped}\\s+(?:${markers}))${BOUNDARY_AFTER}`);
}

const COMPILED = BANKS.flatMap((bank) => [
  ...bank.strong.map((alias) => ({ bank, alias, pattern: aliasPattern(alias, false), weight: alias.length + 10 })),
  ...bank.weak.map((alias) => ({ bank, alias, pattern: aliasPattern(alias, true), weight: alias.length })),
]).sort((left, right) => right.weight - left.weight);

/**
 * نام بانک درون نام یک شرکت یا شخصِ دیگر، بانکِ ما نیست.
 *
 * «بیمه یکساله ۱۲ میلیون به بیمه پاسارگاد دادیم» حق‌بیمه را از «جاری پاسارگاد»
 * برمی‌داشت، و «از حساب ملت به بیمه پاسارگاد» با دو بانک هیچ‌کدام را نمی‌گرفت و
 * بانکی که کاربر گفته بود گم می‌شد. «حق بیمه … از ملت به بیمه پاسارگاد منتقل
 * کردیم» حتی انتقال داخلی میان دو حساب خودمان می‌شد. همین است «بیمه ملت/
 * کارآفرین/سینا/پارسیان/تجارت نو»، «شرکت (بیمهٔ) …»، «لیزینگ پارسیان»، «آقای
 * سینا» و «مجتمع تجاری پاسارگاد»: عنوانِ پیش از نام می‌گوید این نام یک طرف حساب
 * است. بخش منطبق با فاصلهٔ هم‌طول پوشانده می‌شود تا جای تطبیق‌های دیگر جابه‌جا
 * نشود؛ «بانک ملت»، «از ملت دادیم» و پاسارگادِ دوم در «به بیمه پاسارگاد از
 * پاسارگاد دادیم» همچنان بانک‌اند.
 */
// «حساب/کارت شرکت ملت» حسابِ خودِ ماست در بانک ملت، نه شرکتی به نام ملت: «از
// حساب شرکت ملت به حساب شرکت پاسارگاد ۱۰ میلیون منتقل کردیم» انتقال داخلی است
// و پوشاندنش آن را هزینهٔ ده‌میلیونی می‌کرد. فقط «شرکت» این استثنا را دارد؛
// «به حساب آقای سینا» و «حساب شرکت بیمه ملت» همچنان نام طرف حساب‌اند.
const OUR_ACCOUNT_BEFORE = '(?<!(?:حساب|کارت|شبا|سپرده|جاری)[\\s\u200c]+)';
const NON_BANK_TITLE = `(?:${OUR_ACCOUNT_BEFORE}شرکت|بیمه|لیزینگ|کارگزاری|صرافی|آقای|اقای|خانم|جناب|دکتر|مهندس|حاج|حاجی|فروشگاه|مجتمع(?:\\s+تجاری)?|پاساژ|بیمارستان|هتل)`;
const NON_BANK_TITLE_NEXT = '(?:شرکت|بیمه|لیزینگ|کارگزاری|صرافی|آقای|اقای|خانم|جناب|دکتر|مهندس|حاج|حاجی|فروشگاه|مجتمع(?:\\s+تجاری)?|پاساژ|بیمارستان|هتل)';
const STRONG_ALIASES = BANKS.flatMap((bank) => bank.strong).map(normalizePersian)
  .sort((left, right) => right.length - left.length)
  .map((alias) => alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'));
const NON_BANK_NAME = new RegExp(`${BOUNDARY_BEFORE}${NON_BANK_TITLE}(?:\\s+${NON_BANK_TITLE_NEXT})*\\s+(?:${STRONG_ALIASES.join('|')})${BOUNDARY_AFTER}`, 'g');

// واژهٔ بانکی میانِ دو واژهٔ نام، بخشی از نامِ یک شرکت است: «از کیان تجارت پایدار … خریدیم»،
// «پارس ملت پلاست … واریز کرد» (آزمون زندهٔ ۱۲ آبان ۱۴۰۵، A017). همسایه‌ای که حرف اضافه،
// عدد، واحد پول، فعلِ پول، «حساب/بانک/کارت» یا اسمِ پولی (قسط، وام، چک) است نام نیست؛
// «از ملت قسط دادیم»، «حساب ملت»، «۵۰ میلیون ملت واریز» بانک می‌مانند.
const NOT_NAME_NEIGHBOR = new RegExp('^(?:از|به|با|برای|تو|توی|در|و|یا|را|رو|که|هم|این|اون|آن|حساب|بانک|کارت|شعبه|جاری|سپرده|شبا|ایران'
  + '|میلیون|میلیارد|هزار|تومان|تومن|ریال|صد|پول|قسط|وام|چک|کارمزد|سود|اقساط|نقد|نقدی'
  + '|دادیم|دادم|داد|دادن|دادند|ریختیم|ریختم|ریخت|ریختن|زدیم|زدم|زد|زدن|واریز|پرداخت|برداشت|انتقال|منتقل|کردیم|کردم|کرد|کردن|شد|شده|کم|کسر|رفت|اومد|آمد|گرفتیم|گرفتم|گرفت|خریدیم|خریدم|فروختیم)$');
const NAME_WORD = (word) => Boolean(word) && /^[آ-ی‌]{2,}$/.test(word) && !NOT_NAME_NEIGHBOR.test(word);
const SANDWICHED = new RegExp(`(?<=(?:^|\\s)(\\S+)\\s+)(?:${STRONG_ALIASES.join('|')})(?=\\s+(\\S+))`, 'g');
// نامی که با واژهٔ بانکی **آغاز** می‌شود، در آغاز جمله یا بند: «صادرات گستر ۵۰ میلیون واریز کرد»،
// «ملت پلاستیک ۱۲ میلیون داد» (۲۵ آبان ۱۴۰۵، سناریوهای N04 و N05). همسایهٔ چپ ندارد، پس
// SANDWICHED آن را نمی‌دید و پول به حساب بانک صادرات یا ملت نشانده می‌شد. همسایهٔ راست همان
// قاعدهٔ NAME_WORD را دارد: «ملت ۵ میلیون دادیم» و «ملت قسط دادیم» بانک می‌مانند.
const LEADING = new RegExp(`(?<=(?:^|[،,.؛:!؟?])\\s*)(?:${STRONG_ALIASES.join('|')})(?=\\s+(\\S+))`, 'g');

export function maskNonBankNames(normalized) {
  return String(normalized || '').replace(NON_BANK_NAME, (match) => ' '.repeat(match.length))
    .replace(SANDWICHED, (match, left, right) => (NAME_WORD(left) && NAME_WORD(right) ? ' '.repeat(match.length) : match))
    .replace(LEADING, (match, right) => (NAME_WORD(right) ? ' '.repeat(match.length) : match));
}

/**
 * نامِ یک طرف حساب که درونش واژهٔ بانکی هست: خودِ بانک است یا نامِ یک شرکت؟
 *
 * «کیان تجارت پایدار»، «پارس ملت پلاست»، «صادرات گستر» شرکت‌اند؛ «تجارت» در
 * دلِ نام بانکِ تجارت نیست. آزمون زندهٔ ۱۲ آبان ۱۴۰۵، A017: تأمین‌کننده بانک
 * خوانده شد و از طرف‌حساب‌ها بیرون رفت، و کارت بی‌گزینه پرسید «طرف حساب چه کسی است؟».
 *
 * بانک است وقتی واژهٔ «بانک» در نام هست، یا پس از برداشتنِ نامِ بانک چیزی جز
 * شماره، «ایران»، «حساب/جاری/سپرده/کارت» و «شعبهٔ …» نمی‌ماند. «ملت»، «ملت 9614525051»،
 * «حساب جاری ملت» و «صادرات ایران» بانک‌اند.
 *
 * برمی‌گرداند: همان خروجیِ `detectBank` یا null.
 */
const BANK_NAME_FILLER = /^(?:از|به|تو|توی|در|ایران|حساب|جاری|سپرده|کارت|کوتاه|مدت|بلند|قرض|الحسنه|پس|انداز|شرکت|ما|مون|خودمون|خودمان|و|-)$/;
export function bankPartyName(name) {
  const text = normalizePersian(name);
  const hit = detectBank(text);
  if (!hit) return null;
  if (/بانک/.test(text)) return hit;
  const rest = `${text.slice(0, hit.index)} ${text.slice(hit.index + hit.matchedText.length)}`
    .replace(/(?<![آ-ی])شعبه(?![آ-ی]).*$/, ' ')
    .replace(/[\d۰-۹\-_/.]+/g, ' ');
  return rest.split(/\s+/).filter(Boolean).every((word) => BANK_NAME_FILLER.test(word)) ? hit : null;
}

export function bankById(id) {
  return BANKS.find((bank) => bank.id === id) || null;
}

/**
 * بانکِ گفته‌شده در یک جمله.
 *
 * خروجی شامل متنی است که تطبیق خورده، تا فراخوان بتواند پیش از تشخیص دسته و
 * مبلغ آن را ماسک کند. «بانک صادرات» نباید دستهٔ «صادرات» بسازد.
 *
 * فقط یک بانک برمی‌گردد: جمله‌ای که دو بانک دارد («از ملت به پاسارگاد») انتقال
 * بین حساب‌هاست، نه هزینه، و حدس زدن یکی از آن دو بدتر از نگفتن است.
 */
export function detectBank(text) {
  const normalized = maskNonBankNames(normalizePersian(text));
  if (!normalized) return null;
  const hits = [];
  for (const entry of COMPILED) {
    const match = entry.pattern.exec(normalized);
    if (!match) continue;
    if (hits.some((hit) => hit.bank.id === entry.bank.id)) continue;
    hits.push({ bank: entry.bank, matchedText: match[0], index: match.index });
  }
  if (hits.length !== 1) return null;
  const [hit] = hits;
  return { bankId: hit.bank.id, bankName: hit.bank.name, matchedText: hit.matchedText, index: hit.index };
}

/**
 * حسابِ متناظر با یک بانک، از میان حساب‌های دفتر.
 *
 * اینجا می‌ماند تا رابط کاربری و سرور یک قاعده داشته باشند. یک بار همین قاعده
 * در دو جا نوشته شده بود و برگهٔ تأیید پیش از ارسال حساب را روی صندوق می‌گذاشت؛
 * نتیجه‌اش این بود که گفتنِ نام بانک روی مسیر واقعی هیچ اثری نداشت، درحالی‌که
 * آزمون‌های سرور سبز بودند.
 *
 * دو حساب از یک بانک یعنی جمله روشن نیست و هیچ‌کدام انتخاب نمی‌شود: برداشت از
 * حساب اشتباه بدتر از نپرسیدن است.
 */
export function pickBankAccount(accounts = [], bankId = '') {
  if (!bankId) return null;
  const matches = accounts.filter((account) => account
    && account.active !== false && account.kind === 'bank' && account.bankId === bankId);
  return matches.length === 1 ? matches[0] : null;
}

/** آیا جمله بیش از یک بانک نام می‌برد؟ یعنی احتمالاً انتقال بین حساب‌هاست. */
export function mentionsMultipleBanks(text) {
  const normalized = maskNonBankNames(normalizePersian(text));
  const seen = new Set();
  for (const entry of COMPILED) {
    if (entry.pattern.test(normalized)) seen.add(entry.bank.id);
  }
  return seen.size > 1;
}

/**
 * جابه‌جایی پول بین دو حساب خودِ واحد.
 *
 * چرا این تابع لازم بود: `mentionsMultipleBanks` از قبل وجود داشت و تست هم
 * داشت، ولی هیچ کدی صدایش نمی‌زد و «از ملت به پاسارگاد ۵۰ میلیون منتقل کردم»
 * هزینهٔ سایر هزینه‌ها ثبت می‌شد. یک زیان جعلی که — برخلاف پیش‌پرداخت که
 * بالاخره هزینه می‌شود — هیچ‌وقت خودش را اصلاح نمی‌کند.
 *
 * صندوق هم یک مقصد معتبر است: «از بانک ملت به صندوق آوردم» همان‌قدر انتقال
 * داخلی است که بانک به بانک.
 *
 * فعل جابه‌جایی اجباری است. بدون آن، «از بانک ملت به شرکت بهار پرداخت کردم»
 * انتقال داخلی خوانده می‌شد — درحالی‌که پولی واقعاً از دفتر بیرون رفته.
 */
const TRANSFER_VERBS = /منتقل|انتقال|جابه\s*جا|جابجا|واریز\s*کردم\s*به|ریختم\s*به|آوردم\s*به|بردم\s*به|به\s*صندوق\s*آوردم/;
// «تنخواه» صندوق اصلی نیست؛ حساب جدای دارندهٔ تنخواه است (shared/pettyCashSpeech.js).
const CASH_WORDS = /(?<![آ-ی])(صندوق|نقد)(?![آ-ی])/;

export function detectTransferBanks(text) {
  // کنترل ارزان اول: بدون فعل جابه‌جایی، هیچ جمله‌ای انتقال نیست. این تست روی
  // متن خام اجرا می‌شود تا نرمال‌سازی — که یک پیمایش کامل رشته است — فقط برای
  // جمله‌های واقعاً کاندید انجام شود. تایپ زنده بودجهٔ میلی‌ثانیه‌ای دارد.
  if (!text || !TRANSFER_VERBS.test(text)) return null;
  const normalized = maskNonBankNames(normalizePersian(text));
  if (!normalized || !TRANSFER_VERBS.test(normalized)) return null;

  const hits = [];
  for (const entry of COMPILED) {
    const match = entry.pattern.exec(normalized);
    if (!match) continue;
    if (hits.some((hit) => hit.id === entry.bank.id)) continue;
    hits.push({ id: entry.bank.id, name: entry.bank.name, kind: 'bank', index: match.index });
  }
  const cash = CASH_WORDS.exec(normalized);
  if (cash) hits.push({ id: 'cash', name: 'صندوق نقدی', kind: 'cash', index: cash.index });
  if (hits.length !== 2) return null;

  // ترتیب از روی جای واژه در جمله: آنچه زودتر آمده مبدأ است. فارسی گفتاری
  // تقریباً همیشه «از X به Y» است و وقتی هم نیست، ترتیب ذکر همان ترتیب است.
  hits.sort((left, right) => left.index - right.index);
  const [from, to] = hits;
  return from.id === to.id ? null : { from, to };
}
