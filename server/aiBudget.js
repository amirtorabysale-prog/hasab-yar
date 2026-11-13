/**
 * سقف مصرف سرویس‌های AI برای هر کاربر و هر دفتر.
 *
 * هر درخواست به OpenAI یا Gemini پول است. تا پیش از این هیچ سقفی جز سهمیهٔ خود
 * سرویس نبود: یک حساب نفوذشده، یک اسکریپت، یا یک حلقهٔ معیوب در رابط می‌توانست
 * اعتبار ماهانه را در چند دقیقه تمام کند و صدا و فهم را برای همهٔ دفترها بخواباند.
 *
 * سقف روی خود فراخوانی سرویس می‌نشیند، نه روی مسیر HTTP؛ چون یک مسیر ممکن است
 * چند فراخوانی کند (صدا → فهم سایه‌ای) و فهم پس‌زمینه بی‌مسیر هم فراخوانی می‌کند.
 * فراخوانی‌ای که کاربر ندارد (کار زمان‌بندی‌شدهٔ خود سرور) شمرده نمی‌شود؛ آهنگ آن
 * را خود سرور تعیین می‌کند، نه کسی از بیرون.
 *
 * کش فهم (`understanding_extractions`) پیش از این‌جا جواب می‌دهد، پس تکرار یک جمله
 * سهمیه نمی‌خورد.
 */
import { FixedWindowLimiter } from './requestGuards.js';

const envNumber = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
};

export const AI_LIMITS = Object.freeze({
  userPerMinute: envNumber('AI_LIMIT_USER_PER_MINUTE', 20),
  userPerHour: envNumber('AI_LIMIT_USER_PER_HOUR', 300),
  workspacePerDay: envNumber('AI_LIMIT_WORKSPACE_PER_DAY', 2000),
});

const perMinute = new FixedWindowLimiter({ limit: AI_LIMITS.userPerMinute, windowMs: 60_000 });
const perHour = new FixedWindowLimiter({ limit: AI_LIMITS.userPerHour, windowMs: 60 * 60_000 });
const perDay = new FixedWindowLimiter({ limit: AI_LIMITS.workspacePerDay, windowMs: 24 * 60 * 60_000 });

// چه کسی الان فراخوانی می‌کند. `server/index.js` آن را به زمینهٔ درخواست وصل می‌کند؛
// این ماژول خودش لایهٔ داده را import نمی‌کند تا چرخهٔ import نسازد.
let actorResolver = () => null;
let onExceeded = () => {};
export function setAiActorResolver(resolver) { actorResolver = typeof resolver === 'function' ? resolver : () => null; }
export function setAiBudgetListener(listener) { onExceeded = typeof listener === 'function' ? listener : () => {}; }

export function aiBudgetError(retryAfterSeconds, scope) {
  const message = scope === 'workspace'
    ? 'سقف روزانهٔ استفاده از AI برای این دفتر پر شده است؛ فردا دوباره در دسترس است یا با مدیر سامانه تماس بگیر.'
    : 'درخواست‌های AI در چند دقیقهٔ اخیر زیاد بود؛ کمی صبر کن و دوباره امتحان کن.';
  return Object.assign(new Error(message), { code: 'AI_RATE_LIMIT', status: 429, retryAfterSeconds, scope });
}

/**
 * پیش از هر فراخوانی پولی صدا زده می‌شود؛ اگر سقف پر باشد خطای ۴۲۹ پرتاب می‌کند.
 * ترتیب سنجش مهم است: اول سقف‌های بزرگ‌تر بی‌مصرف سنجیده می‌شوند تا درخواستی که
 * رد می‌شود از سهمیهٔ کوچک‌تر کم نکند.
 */
export function consumeAiCall(kind, now = Date.now()) {
  const actor = actorResolver();
  if (!actor?.userId) return { counted: false };
  const checks = [
    [perDay, `ws:${actor.workspaceId || 'none'}`, 'workspace'],
    [perHour, `user:${actor.userId}`, 'user'],
    [perMinute, `user:${actor.userId}`, 'user'],
  ];
  for (const [limiter, key, scope] of checks) {
    const bucket = limiter.buckets.get(key);
    if (bucket && bucket.resetAt > now && bucket.count + 1 > limiter.limit) {
      const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      try { onExceeded({ ...actor, kind, scope, retryAfterSeconds }); } catch { /* ثبت رویداد نباید پاسخ را عوض کند */ }
      throw aiBudgetError(retryAfterSeconds, scope);
    }
  }
  for (const [limiter, key] of checks) limiter.consume(key, now);
  return { counted: true };
}

export function resetAiBudget() { perMinute.reset(); perHour.reset(); perDay.reset(); }
