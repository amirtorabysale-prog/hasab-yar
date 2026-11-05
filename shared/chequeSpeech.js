import { normalizePersian } from './normalize.js';
import { detectBank } from './banks.js';
import { insiderGaveCheque } from './voiceIntent.js';

/**
 * کارِ گفته‌شده با یک چک — فقط خواندن جمله، هیچ تصمیم حسابداری.
 *
 * آزمون زندهٔ ۱۰۰ تراکنش (۱۲ و ۱۴ آبان ۱۴۰۵): مسیر فهم هر جمله‌ای که «چک» داشت را با
 * «چک تا وصول نشود پول نیست؛ ثبت چک از کارت چک یا با حسابدار است» به صف حسابدار
 * می‌فرستاد — چک تازه، وصول، برگشت و واگذاری یکسان (A022 تا A031). دفتر چک‌ها همهٔ
 * این کارها را دارد؛ این‌جا فقط خوانده می‌شود کدام کار و کدام جهت گفته شده.
 *
 * action:
 *   record    چک تازه گرفتیم یا دادیم («یه چک ۲۵۰ میلیونی از X گرفتیم»، «چک ۱۵۰ میلیونی به X دادیم»)
 *   clear     وصول یا پاسِ چکی که در دفتر هست («وصول شد به آینده»، «از آینده پاس شد»، «از ملت کسر شد»)
 *   deposit   چکِ دریافتی به بانک سپرده شد و هنوز وصول نشده («خوابوندیم به ملت»)
 *   bounce    برگشت خورد
 *   endorse   چکِ دریافتی را به دیگری دادیم («چک مرینوس رو دادیم به جونقان»)
 *
 * direction: 'receivable' (چکِ دیگران نزد ما)، 'payable' (چکی که خودمان کشیده‌ایم)، یا null
 * وقتی جمله نمی‌گوید — آن‌وقت دفتر چک‌ها در هر دو جهت جست‌وجو می‌شود یا پرسیده می‌شود.
 *
 * null: جمله از چک نمی‌گوید، یا از چیزی می‌گوید که این مسیر نیست — دسته‌چک، چک ضمانت،
 * چکِ تاریخ‌نداشته یا بی‌نام.
 */
const CHEQUE = /(?:^|[\s«(،])چک(?=$|[\s.،؛!؟»)ِ‌]|ی\s|مون|مان|ش\s|شو)/;
const NOT_THIS_PATH = /دسته\s*چک|ضمانت|تضمین|وثیقه|حسن\s*انجام|در\s*وجه\s*کسی|نه\s*تاریخ\s*داره/;
// برگشت فقط «برگشت خورد» یا کارِ بانک است. «چک ما رو برگشت داد / پس داد / عودت داد» یعنی
// طرف چک را پس داد (ابطال)، نه برگشتِ بانکی — آن با حسابدار است (`GIVEN_BACK`).
const BOUNCE = /برگشت\s*(?:خورد|خورده|خوردن|خوردند)|برگشتی\s*(?:شد|اومد|آمد|خورد|خورده)|(?:بانک|حساب)\s*(?:\S+\s+){0,4}?برگشت\s*(?:زد|زده|داد|داده)/;
const GIVEN_BACK = /(?:برگشت|پس|عودت|مرجوع)\s*(?:ش\s*)?(?:داد|دادن|دادند|دادیم|فرستاد|فرستادن)(?![آ-ی])|برگردوند|برگرداند|پس\s*گرفت/;
const CLEARED = /وصول\s*(?:شد|شده|کردیم|کردم|کرد)|پاس\s*(?:شد|شده|کردیم|کردم|کرد|کردن)|نقد\s*شد|نشست\s*(?:تو|به|روی|توی)|(?:کسر|کم)\s*شد|برداشت\s*شد/;
const DEPOSITED = /خوابوند(?:یم|م|ه)|خواباند(?:یم|م|ه)|(?:دادیم|دادم|سپردیم|سپردم|گذاشتیم|گذاشتم)\s*(?:به\s*|تو\s*)?(?:بانک\s*|حساب\s*)?(?:\S+\s*)?(?:برای\s*)?وصول|برای\s*وصول\s*(?:به\s*|تو\s*)?(?:بانک\s*|حساب\s*)?(?:\S+\s*)?(?:دادیم|دادم|سپردیم|گذاشتیم)/;
// «چک ۱۰۰ میلیونی مرینوس رو دادیم به …»: صاحبِ چک پیش از «رو» آمده؛ چکِ خودِ ما صاحب ندارد.
const ENDORSE = /چک\s+(?:(?:[\d۰-۹][\d۰-۹.,]*|یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده|صد|دویست|سیصد|پانصد)\s+)?(?:(?:میلیون|میلیارد|هزار)\s+)?(?:(?:میلیونی|میلیاردی|هزارتومنی|تومنی|تومانی)\s+)?([آ-ی‌]+(?:\s+[آ-ی‌]+){0,3})\s+(?:رو|را)\s+(?:\S+\s+){0,5}?(?:دادیم|دادم|واگذار\s*کردیم|واگذار\s*کردم|خرج\s*کردیم|پشت\s*نویسی\s*کردیم)(?![آ-ی])/;
const PASS_THROUGH = /خرج\s*کرد(?:یم|م)|پشت\s*نویس|واگذار\s*کرد(?:یم|م)/;
const NOT_A_DRAWER = /^(?:میلیونی|میلیاردی|تومنی|تومانی|هزارتومنی|مون|مان|خودمون|خودمان|ما|اون|این|همون|همین|قبلی|بعدی|تازه|جدید|دیگه|دیگر)$/;
// جهتِ چکِ تازه: «گرفتیم»، «داد»، «دادن» (سوم‌شخص) یعنی چک به ما رسید؛ «دادیم»، «کشیدیم» یعنی دادیم.
const RECEIVED_NEW = /(?<![آ-ی])(?:گرفتیم|گرفتم|دریافت\s*کردیم|دریافت\s*کردم|داد|دادن|دادند|داده)(?![آ-ی])/;
const ISSUED_NEW = /(?<![آ-ی])(?:دادیم|دادم|کشیدیم|کشیدم|نوشتیم|نوشتم|صادر\s*کردیم|صادر\s*کردم)(?![آ-ی])/;
// چکِ خودِ ما در وصول و برگشت: «چکمون»، «چکی که دادیم»، «از <بانک ما> پاس شد/کسر شد».
const OURS = /چک(?:\s*)(?:مون|مان|ما)(?![آ-ی])|چکی\s*که\s*(?:\S+\s+){0,3}?(?:دادیم|کشیدیم|داده\s*بودیم|کشیده\s*بودیم)(?![آ-ی])|که\s*بهش\s*داده\s*بودیم/;
const THEIRS = /چکی\s*که\s*(?:\S+\s+){0,3}?(?:داده\s*بود|داده\s*بودن|گرفته\s*بودیم|گرفتیم)(?![آ-ی])|چک\s*مشتری/;

/** «از <بانک> پاس شد/کسر شد/کم شد» — پول از حساب ما رفت. */
function fromOurBank(text) {
  return [...text.matchAll(/(?<![آ-ی])از\s+(?:حساب\s+|بانک\s+)?([آ-ی]+)(?![آ-ی])/g)].some((match) => detectBank(`بانک ${match[1]}`));
}
/** «وصول شد به آینده»، «نشست تو ملت»، «به حساب ملت». */
function intoOurBank(text) {
  return /وصول|نشست/.test(text)
    || [...text.matchAll(/(?<![آ-ی])(?:به|تو|توی)\s+(?:حساب\s+|بانک\s+)?([آ-ی]+)(?![آ-ی])/g)].some((match) => detectBank(`بانک ${match[1]}`));
}

export function readChequeAction(input) {
  const text = normalizePersian(String(input || ''));
  if (!CHEQUE.test(` ${text} `) || NOT_THIS_PATH.test(text)) return null;
  if (GIVEN_BACK.test(text) && !BOUNCE.test(text)) return null;
  if (BOUNCE.test(text)) {
    const direction = OURS.test(text) ? 'payable' : THEIRS.test(text) ? 'receivable' : null;
    return { action: 'bounce', direction };
  }
  // «… با چک نقدی تسویه کردم، چک هم پاس شد»: چکی که همین حالا داده یا گرفته شد و همان‌جا نقد
  // شد، پرداختِ نقدی است و در دفتر چک‌ها نیست؛ مسیرِ پرداخت می‌رود (آزمون استرس T009).
  if (CLEARED.test(text) && /(?<![آ-ی])با\s*(?:یه\s*|یک\s*)?چک|(?<![آ-ی])(?:دادیم|دادم|گرفتیم|گرفتم|کشیدیم|کشیدم)(?![آ-ی])|(?:تسویه|پرداخت)\s*کرد(?:م|یم)(?![آ-ی])/.test(text)) return null;
  if (CLEARED.test(text)) {
    const out = OURS.test(text) || (/پاس|کسر|کم\s*شد|برداشت/.test(text) && fromOurBank(text));
    const into = THEIRS.test(text) || intoOurBank(text);
    return { action: 'clear', direction: out && !into ? 'payable' : into && !out ? 'receivable' : null };
  }
  if (DEPOSITED.test(text)) return { action: 'deposit', direction: 'receivable' };
  const endorsed = ENDORSE.exec(text);
  if ((endorsed && !NOT_A_DRAWER.test(endorsed[1].split(/\s+/)[0]) && !detectBank(`بانک ${endorsed[1]}`) && /(?<![آ-ی])به\s+/.test(text))
    || (PASS_THROUGH.test(text) && /چک\s*(?:\S+\s*){0,3}(?:مشتری|شخص\s*ثالث|\S+\s+(?:رو|را))/.test(text))) {
    return { action: 'endorse', direction: 'receivable', drawer: endorsed ? endorsed[1] : null };
  }
  const received = RECEIVED_NEW.test(text) || /به\s*(?:ما|من)\s*(?:داد|دادن)/.test(text);
  const issued = ISSUED_NEW.test(text);
  const direction = received && !issued ? 'receivable' : issued && !received ? 'payable' : null;
  // «مدیرعامل از حساب شخصیش چک … اجاره رو داد»، «شریکم چک … داد»: خودیِ شرکت چکِ هزینهٔ ما را
  // داده، نه چکِ دریافتی از بیرون — همان قاعدهٔ کارت چک (`insiderGaveCheque`)؛ با حسابدار است.
  if (direction !== 'payable' && insiderGaveCheque(text)) return null;
  return { action: 'record', direction };
}

/** «۳ تا چک»، «دو برگ چک» — سری، نه یک چک. */
export function chequeLeafCount(input) {
  const text = normalizePersian(String(input || ''));
  const words = { یک: 1, دو: 2, سه: 3, چهار: 4, پنج: 5, شش: 6, هفت: 7, هشت: 8, نه: 9, ده: 10, دوازده: 12 };
  const match = text.match(/(?<![آ-ی\d])(\d{1,2}|یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده|دوازده)\s*(?:تا|عدد|برگ|فقره)\s*چک/);
  if (!match) return 0;
  const count = /\d/.test(match[1]) ? Number(match[1]) : words[match[1]];
  return count > 1 ? count : 0;
}

// واژه‌هایی که نامِ صاحب چک نیستند: مبلغ، واحد، فعل و حرف اضافه.
const NAME_STOP = /^(?:[\d۰-۹][\d۰-۹.,]*|و|یه|یک|میلیون|میلیونی|میلیارد|میلیاردی|هزار|تومن|تومان|ریال|تومنی|تومانی|رو|را|از|به|تو|توی|با|که|وصول|پاس|برگشت|برگشتی|نشست|کسر|کم|شد|خورد|خوابوندیم|خواباندیم|دادیم|دادم|گرفتیم|بابت|سررسید|تاریخ|حساب|بانک|مون|مان|ما|داده|داد|دادن|بود|بودیم|بودن|کشیده|کشیدیم|گرفته|اومد|آمد|هم|دیگه|ارزش|افزوده|مالیات|اجاره|قسط)$/;

/**
 * نامِ صاحب یا گیرندهٔ چک از خودِ جمله، برای مسیر بی‌AI: «چک ۱۶۰ میلیونی تابان بافت وصول شد» ← «تابان بافت»،
 * «چک آروند پیشه ۱۸۶ میلیون … پاس شد» ← «آروند پیشه». کارت تسویه «بافت» و «آینده» می‌خواند.
 */
export function chequePartyName(input) {
  const text = normalizePersian(String(input || ''));
  const after = text.split(/(?<![آ-ی])چک(?:ی|ِ)?(?![آ-ی])/)[1] || '';
  const words = [];
  for (const word of after.split(/\s+/).filter(Boolean)) {
    const clean = word.replace(/[،,.؛:]+$/, '');
    if (NAME_STOP.test(clean) || detectBank(`بانک ${clean}`)) { if (words.length) break; continue; }
    words.push(clean);
    if (words.length === 4 || /[،,.؛:]$/.test(word)) break;
  }
  return words.join(' ');
}

/** گیرندهٔ چکِ واگذارشده: «… دادیم به امید گستر جونقان بابت بدهیمون» ← «امید گستر جونقان». */
export function chequeEndorseeName(input) {
  const text = normalizePersian(String(input || ''));
  for (const match of text.matchAll(/(?<![آ-ی])به\s+([^،,.؛]+)/g)) {
    const words = [];
    for (const word of match[1].split(/\s+/).filter(Boolean)) {
      if (NAME_STOP.test(word) || detectBank(`بانک ${word}`)) break;
      words.push(word);
      if (words.length === 4) break;
    }
    if (words.length) return words.join(' ');
  }
  return '';
}

/**
 * چک‌های بازِ دفتر که با جمله می‌خوانند — همان قاعده در سرور (`openChequeCandidates`) و کارت بی‌AI.
 * نام با واژه‌های کامل، مبلغ دقیق، جهت اگر گفته شده. `sameParty` فقط برای گفتن، نه انتخاب.
 */
export function matchOpenCheques(cheques = [], { direction = null, amount = null, name = '', canonical = (value) => normalizePersian(String(value || '')) } = {}) {
  const rows = cheques.filter((row) => !direction || row.direction === direction);
  const words = canonical(name).split(/\s+/).filter((word) => word.length > 1);
  const named = words.length ? rows.filter((row) => { const have = canonical(row.counterpartyName).split(/\s+/); return words.every((word) => have.includes(word)); }) : rows;
  const wanted = Number(amount) > 0 ? Math.round(Number(amount)) : null;
  return {
    exact: named.filter((row) => wanted === null || Number(row.amount) === wanted),
    sameParty: words.length ? named.filter((row) => wanted !== null && Number(row.amount) !== wanted) : [],
  };
}
