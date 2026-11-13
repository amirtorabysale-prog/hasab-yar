/**
 * لاگ سرور، بی‌راز.
 *
 * تا پیش از این هر خطا با `console.error(error)` خام نوشته می‌شد. شیء خطا هرچه
 * داشت — بدنهٔ درخواست در `details`، پاسخ سرویس بیرونی، نشانی با کلید در
 * querystring — بی‌صافی به لاگ Railway می‌رفت. این‌جا یک راه نوشتن است و هر
 * مقداری پیش از نوشتن از سه صافی می‌گذرد:
 *
 *  1. کلیدهای حساس (رمز، توکن، کوکی، کلید API، Authorization) به‌جای مقدار
 *     `[redacted]` می‌گیرند، در هر عمقی.
 *  2. رشته‌ها از الگوهای شناخته‌شدهٔ راز پاک می‌شوند: `key=...` در نشانی، `Bearer ...`،
 *     کلیدهای `sk-...` و `AIza...`.
 *  3. رشتهٔ بلند بریده می‌شود؛ لاگ جای متن کامل کاربر نیست.
 *
 * خروجی یک خط JSON است تا در Railway جست‌وجوپذیر باشد.
 */

const SENSITIVE_KEY = /pass(word|wd)?|secret|token|cookie|authorization|api[-_]?key|session|csrf|credential|private[-_]?key|^key$/i;
const MAX_STRING = 600;
const MAX_DEPTH = 5;
const MAX_KEYS = 40;

export function redactText(value) {
  return String(value)
    .replace(/([?&](?:key|api_key|apikey|token|access_token|password)=)[^&\s"']+/gi, '$1[redacted]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(/\bsk-[A-Za-z0-9_-]{8,}/g, 'sk-[redacted]')
    .replace(/\bAIza[0-9A-Za-z_-]{20,}/g, 'AIza[redacted]');
}

function clip(text) {
  const clean = redactText(text);
  return clean.length > MAX_STRING ? `${clean.slice(0, MAX_STRING)}…[+${clean.length - MAX_STRING}]` : clean;
}

export function redact(value, depth = 0, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return clip(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return String(value);
  if (typeof value === 'function' || typeof value === 'symbol') return undefined;
  if (Buffer.isBuffer(value) || ArrayBuffer.isView(value)) return `[binary ${value.byteLength} bytes]`;
  if (seen.has(value)) return '[circular]';
  if (depth >= MAX_DEPTH) return '[deep]';
  seen.add(value);
  if (value instanceof Error) {
    const output = { name: value.name, message: clip(value.message) };
    if (value.code) output.code = String(value.code);
    if (value.status) output.status = value.status;
    if (value.stack) output.stack = clip(value.stack.split('\n').slice(0, 8).join('\n'));
    if (value.cause) output.cause = redact(value.cause, depth + 1, seen);
    return output;
  }
  if (Array.isArray(value)) return value.slice(0, MAX_KEYS).map((item) => redact(item, depth + 1, seen));
  const output = {};
  for (const [key, item] of Object.entries(value).slice(0, MAX_KEYS)) {
    output[key] = SENSITIVE_KEY.test(key) ? '[redacted]' : redact(item, depth + 1, seen);
  }
  return output;
}

function write(level, event, fields) {
  const line = JSON.stringify({ at: new Date().toISOString(), level, event, ...redact(fields || {}) });
  if (level === 'error') console.error(line); else if (level === 'warn') console.warn(line); else console.log(line);
}

export const log = {
  info: (event, fields) => write('info', event, fields),
  warn: (event, fields) => write('warn', event, fields),
  error: (event, fields) => write('error', event, fields),
};
