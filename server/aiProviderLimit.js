/**
 * پاسخ ۴۲۹ سرویس AI: اعتبارِ تمام‌شده یا محدودیتِ موقت؟
 *
 * ۱۳ آبان ۱۴۰۵: همهٔ «تحلیل کن»ها روی سایت ۴۲۹ گرفتند و پیام فقط می‌گفت «اعتبار یا
 * سهمیه محدود شده». مانده واقعاً ‎-$0.32 بود، ولی نه پیام و نه لاگ Railway این را
 * نمی‌گفت، چون بدنهٔ خطای OpenAI خوانده نمی‌شد. OpenAI هر دو را ۴۲۹ می‌دهد و فرقشان
 * در `error.code` یا `error.type` است: `insufficient_quota` (و بودجهٔ پروژه) در برابر
 * `rate_limit_exceeded`. Gemini بی‌اعتباری را `RESOURCE_EXHAUSTED` با متن «billing» یا
 * «quota» می‌گوید.
 */
const BILLING = /insufficient_quota|billing|hard_limit|budget|exceeded your current quota|check your plan/i;

/** بدنهٔ خطا را بی‌آنکه پاسخ را بشکند می‌خواند؛ پاسخ ساختگیِ بی‌بدنه هم شیء خالی می‌دهد. */
export async function readProviderErrorBody(response) {
  if (typeof response?.json !== 'function') return {};
  try { return (await response.json()) || {}; } catch { return {}; }
}

/**
 * `{ billing, retryAfterSeconds, upstream }` برای پاسخ ۴۲۹.
 * `upstream` فقط کد و نوع و متن کوتاه است — هیچ کلید یا سرآیندی در آن نیست — تا در لاگ بیاید.
 */
export function classifyProviderLimit(response, body = {}) {
  const error = body?.error || {};
  const upstream = {
    status: response?.status ?? null,
    code: error.code ? String(error.code).slice(0, 80) : null,
    type: error.type || error.status ? String(error.type || error.status).slice(0, 80) : null,
    message: error.message ? String(error.message).slice(0, 200) : null,
  };
  const billing = [upstream.code, upstream.type, upstream.message].some((value) => value && BILLING.test(value));
  const header = Number(response?.headers?.get?.('retry-after'));
  return { billing, retryAfterSeconds: Number.isFinite(header) && header > 0 ? header : null, upstream };
}

/** پیام فارسیِ ۴۲۹، جدا برای اعتبارِ تمام‌شده و محدودیتِ موقت. */
export function providerLimitMessage({ billing, retryAfterSeconds }, provider = 'openai') {
  if (billing) {
    return provider === 'gemini'
      ? 'اعتبار یا سهمیهٔ Gemini تمام شده است؛ در Google AI Studio صورت‌حساب و سهمیه را بررسی کن.'
      : 'اعتبار حساب OpenAI تمام شده است؛ در platform.openai.com بخش Billing اعتبار بخر یا auto-reload را روشن کن، بعد دوباره امتحان کن.';
  }
  const wait = retryAfterSeconds ? ` (حدود ${Math.ceil(retryAfterSeconds)} ثانیه)` : '';
  return `سرویس AI موقتاً درخواست‌ها را محدود کرده است؛ کمی بعد${wait} دوباره امتحان کن.`;
}
