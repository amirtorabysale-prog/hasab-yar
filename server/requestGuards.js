/**
 * نگهبان‌های عمومی درخواست: سقف تعداد، شکل بدنه، و اجرای یک‌بارهٔ عملیات.
 *
 * هر سه پیش از منطق مسیرها و برای همهٔ ۲۰۰ مسیر تغییردهنده یک‌جا اعمال می‌شوند
 * (`server/index.js`)، تا هیچ مسیر تازه‌ای بی‌آن‌ها نماند.
 */
import { createHash } from 'node:crypto';

// ── سقف تعداد درخواست ───────────────────────────────────────────────────────────
//
// پنجرهٔ ثابت در حافظه. حساب‌یار یک فرایند است (Railway، یک نمونه)، پس حافظه
// همان حقیقت است و پایگاه‌داده لازم نیست. با چند نمونه باید به انبار مشترک برود.
export class FixedWindowLimiter {
  constructor({ limit, windowMs }) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.buckets = new Map();
  }

  consume(key, now = Date.now(), cost = 1) {
    if (this.buckets.size > 20_000) this.sweep(now);
    let bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + this.windowMs };
      this.buckets.set(key, bucket);
    }
    if (bucket.count + cost > this.limit) {
      return { allowed: false, remaining: 0, retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
    }
    bucket.count += cost;
    return { allowed: true, remaining: this.limit - bucket.count, retryAfterSeconds: 0 };
  }

  sweep(now = Date.now()) {
    for (const [key, bucket] of this.buckets) if (bucket.resetAt <= now) this.buckets.delete(key);
  }

  reset() { this.buckets.clear(); }
}

const envNumber = (name, fallback, environment = process.env) => {
  const value = Number(environment[name]);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
};

/**
 * سقف‌ها. عددها از رفتار واقعی رابط آمده‌اند: باز شدن صفحهٔ امروز حدود ۲۵ درخواست
 * هم‌زمان است و کار تند حسابدار در صف بیش از ۲۰۰ درخواست در دقیقه نمی‌شود. ۶۰۰
 * یعنی کاربر واقعی هرگز به آن نمی‌رسد و اسکریپت یا حلقهٔ معیوب فوراً می‌رسد.
 */
export function rateLimitConfig(environment = process.env) {
  return {
    // پیش از احراز هویت، برای هر شبکه: ورود، وضعیت نشست، و هر مسیر /api بی‌نشست.
    anonymousPerMinute: envNumber('RATE_LIMIT_ANONYMOUS_PER_MINUTE', 120, environment),
    // پس از احراز هویت، برای هر کاربر، همهٔ مسیرها.
    userPerMinute: envNumber('RATE_LIMIT_USER_PER_MINUTE', 600, environment),
    // تغییردهنده‌ها جداگانه سخت‌ترند: ۱۲۰ ثبت در دقیقه برای انسان بس است.
    userMutationsPerMinute: envNumber('RATE_LIMIT_USER_MUTATIONS_PER_MINUTE', 120, environment),
  };
}

// ── شکل بدنه ────────────────────────────────────────────────────────────────────
//
// اعتبارسنجی معنایی (مبلغ، تاریخ، شناسه) کار هر مسیر است و در دامنه انجام
// می‌شود. این‌جا فقط چیزی رد می‌شود که هیچ مسیری نباید هرگز ببیند:
//  - کلیدهای `__proto__`، `constructor`، `prototype`: `JSON.parse` آن‌ها را کلید
//    عادی می‌سازد، اما اولین `Object.assign` یا ادغام عمیق پروتوتایپ را آلوده می‌کند.
//  - عمق و تعداد گرهٔ غیرعادی: بدنهٔ ۲۵۶ کیلوبایتی می‌تواند ده‌ها هزار آرایهٔ تودرتو
//    باشد که هر پیمایش بازگشتی را از کار می‌اندازد.
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
export const BODY_LIMITS = Object.freeze({ maxDepth: 24, maxNodes: 50_000, maxKeyLength: 200 });

export function inspectBody(value, limits = BODY_LIMITS) {
  if (value === undefined || value === null) return null;
  let nodes = 0;
  const stack = [[value, 0]];
  while (stack.length) {
    const [item, depth] = stack.pop();
    nodes += 1;
    if (nodes > limits.maxNodes) return 'BODY_TOO_COMPLEX';
    if (depth > limits.maxDepth) return 'BODY_TOO_DEEP';
    if (item === null || typeof item !== 'object') continue;
    if (Array.isArray(item)) { for (const child of item) stack.push([child, depth + 1]); continue; }
    for (const key of Object.keys(item)) {
      if (FORBIDDEN_KEYS.has(key)) return 'BODY_FORBIDDEN_KEY';
      if (key.length > limits.maxKeyLength) return 'BODY_KEY_TOO_LONG';
      stack.push([item[key], depth + 1]);
    }
  }
  return null;
}

// ── اجرای یک‌بارهٔ عملیات (Idempotency) ────────────────────────────────────────
//
// رابط برای هر عملیات تغییردهنده یک کلید تصادفی در `Idempotency-Key` می‌فرستد؛
// صف آفلاین برای هر قلم همان کلید را در هر تلاش. اگر سرور کار را انجام داده و
// پاسخ در راه گم شده باشد، تکرار همان کلید همان پاسخ را پس می‌گیرد و ثبت دوم
// ساخته نمی‌شود.
//
// قواعد:
//  - کلید مال کاربر است: کلید کاربر دیگر هرگز پاسخ این کاربر را نمی‌دهد.
//  - همان کلید با بدنه یا مسیر دیگر = خطای ۴۲۲، نه اجرای تازه.
//  - کلیدی که هنوز در حال اجراست = ۴۰۹؛ رابط کمی بعد دوباره می‌پرسد.
//  - فقط پاسخ موفق (2xx) نگه داشته می‌شود. ۴۰۹ «شاید تکراری» یا «حساب منفی می‌شود»
//    یعنی هیچ چیز ثبت نشده و رابط همان درخواست را با تأیید دوباره می‌فرستد؛ خطای
//    ورودی و ۵xx هم چیزی ننوشته‌اند (نوشتن‌ها در تراکنش‌اند). پس تکرارشان باید دوباره اجرا شود.
//  - ۲۴ ساعت نگه داشته می‌شود؛ صف آفلاین بیش از آن کهنه نمی‌ماند.
export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
const PENDING_STALE_MS = 2 * 60 * 1000;
const KEY_PATTERN = /^[A-Za-z0-9_.:-]{8,100}$/;
const MAX_STORED_RESPONSE = 256 * 1024;

export function ensureIdempotencySchema(database) {
  database.exec(`CREATE TABLE IF NOT EXISTS idempotency_keys (
    user_id TEXT NOT NULL,
    key TEXT NOT NULL,
    workspace_id TEXT NOT NULL,
    method TEXT NOT NULL,
    route TEXT NOT NULL,
    body_hash TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('pending','done')),
    status INTEGER,
    response TEXT,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, key)
  );
  CREATE INDEX IF NOT EXISTS idx_idempotency_created ON idempotency_keys(created_at);`);
}

export const validIdempotencyKey = (key) => KEY_PATTERN.test(String(key || ''));

export function requestHash(method, path, body) {
  let serialized = '';
  try { serialized = body === undefined ? '' : JSON.stringify(body); } catch { serialized = '[unserializable]'; }
  return createHash('sha256').update(`${method}\n${path}\n${serialized}`).digest('hex');
}

let lastIdempotencyPrune = 0;

export function beginIdempotent(database, { userId, workspaceId, key, method, path, body }, now = new Date()) {
  if (now.getTime() - lastIdempotencyPrune > 10 * 60 * 1000) {
    lastIdempotencyPrune = now.getTime();
    database.prepare('DELETE FROM idempotency_keys WHERE created_at<?').run(new Date(now.getTime() - IDEMPOTENCY_TTL_MS).toISOString());
  }
  const hash = requestHash(method, path, body);
  const existing = database.prepare(`SELECT workspace_id AS workspaceId,body_hash AS bodyHash,state,status,response,created_at AS createdAt
    FROM idempotency_keys WHERE user_id=? AND key=?`).get(userId, key);
  if (existing && now.getTime() - new Date(existing.createdAt).getTime() > IDEMPOTENCY_TTL_MS) {
    database.prepare('DELETE FROM idempotency_keys WHERE user_id=? AND key=?').run(userId, key);
  } else if (existing) {
    if (existing.bodyHash !== hash || existing.workspaceId !== workspaceId) {
      return { action: 'reject', status: 422, code: 'IDEMPOTENCY_KEY_REUSED', message: 'این شناسهٔ عملیات قبلاً برای درخواست دیگری به کار رفته است.' };
    }
    if (existing.state === 'done') {
      return { action: 'replay', status: existing.status, body: existing.response === null ? null : JSON.parse(existing.response) };
    }
    if (now.getTime() - new Date(existing.createdAt).getTime() < PENDING_STALE_MS) {
      return { action: 'reject', status: 409, code: 'IDEMPOTENCY_IN_PROGRESS', message: 'همین عملیات هنوز در حال انجام است؛ چند لحظه بعد دوباره نگاه کن.', retryAfterSeconds: 2 };
    }
    // اجرای قبلی بی‌پاسخ ماند (فرایند وسط کار بسته شد): مثل اجرای تازه.
    database.prepare('DELETE FROM idempotency_keys WHERE user_id=? AND key=?').run(userId, key);
  }
  database.prepare(`INSERT INTO idempotency_keys (user_id,key,workspace_id,method,route,body_hash,state,created_at)
    VALUES (?,?,?,?,?,?,'pending',?)`).run(userId, key, workspaceId, method, String(path).slice(0, 300), hash, now.toISOString());
  return { action: 'proceed' };
}

export function finishIdempotent(database, { userId, key }, { status, body }) {
  if (!(status >= 200 && status < 300)) {
    database.prepare("DELETE FROM idempotency_keys WHERE user_id=? AND key=? AND state='pending'").run(userId, key);
    return;
  }
  let stored = null;
  if (body !== undefined && body !== null) {
    try { stored = JSON.stringify(body); } catch { stored = null; }
    // پاسخ بسیار بزرگ (فهرست کامل پس از ثبت) نگه داشته نمی‌شود؛ تکرار فقط می‌گوید «انجام شده».
    if (stored && stored.length > MAX_STORED_RESPONSE) stored = JSON.stringify({ replayed: true, message: 'این عملیات قبلاً انجام شده است.' });
  }
  database.prepare(`UPDATE idempotency_keys SET state='done',status=?,response=? WHERE user_id=? AND key=?`).run(status, stored, userId, key);
}
