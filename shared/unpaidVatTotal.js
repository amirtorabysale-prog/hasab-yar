import { extractAmounts } from './parser.js';
import { normalizePersian } from './normalize.js';
import { exclusiveVatTotal, statedVatSplit } from './vatSpeech.js';

/**
 * جمعِ بدهی یا طلبِ بازی که مبلغش «به‌علاوهٔ X درصد ارزش افزوده» گفته شده.
 *
 * «فاکتور خرید … ۴۰ میلیون تومان به‌علاوهٔ ۱۰ درصد ارزش افزوده، پولش هنوز ندادیم»
 * بدهیِ ۴۴ است (آزمون زندهٔ ۴ آبان ۱۴۰۵). سازندهٔ رویداد و برگهٔ فهم هر دو از
 * همین تابع می‌خوانند تا یک عدد بگویند.
 *
 * null وقتی نرخ گفته نشده، یا خودِ این مبلغ جمعِ عددِ دیگری از همین جمله است
 * («… به‌علاوهٔ ۱۰ درصد، میشه ۴۴»): جمع دوباره جمع نمی‌شود. مبلغ ممکن است به
 * ریال باشد و عدد جمله به تومان؛ هر دو سنجیده می‌شوند.
 */
export function unpaidVatTotal(text, amount) {
  // جمعِ گفته‌شده فقط وقتی جمع می‌شود که این مبلغ خالص باشد؛ مبلغی که خودش جمع است دوباره جمع نمی‌شود.
  const stated = statedVatTotal(text, amount);
  if (stated) return stated.net === Number(amount) ? stated : null;
  const total = exclusiveVatTotal(text, amount);
  if (!total) return null;
  const spoken = extractAmounts(String(text || '')).spans.map((span) => span.amount);
  const alreadyGross = spoken.some((value) => [1, 10].some((unit) => exclusiveVatTotal(text, value * unit)?.gross === total.net));
  return alreadyGross ? null : total;
}

/**
 * تفکیکِ گفته‌شده با عدد (`statedVatSplit`) به واحدِ `amount`: همان عدد (تومان) یا ده برابرش
 * (ریال)، وقتی `amount` خالص یا جمعِ همان تفکیک است. برخلاف نرخِ تنها، این عددها را ثبت‌کننده
 * گفته است؛ پس برای پولِ جابه‌جاشده هم جمع ساخته می‌شود.
 */
export function statedVatTotal(text, amount = null) {
  const said = normalizePersian(String(text || ''));
  const { text: read, spans } = extractAmounts(said);
  const split = statedVatSplit(read, spans);
  if (!split) return null;
  const unit = amount == null ? 1 : [1, 10].find((factor) => [split.net * factor, split.gross * factor].includes(Number(amount)));
  if (!unit) return null;
  return { net: split.net * unit, tax: split.tax * unit, gross: split.gross * unit, rateBps: split.rateBps };
}
