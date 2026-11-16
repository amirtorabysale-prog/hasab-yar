import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const runtimeCsrfSecret = process.env.CSRF_SECRET || randomBytes(32).toString('hex');
const MINIMUM_PRODUCTION_SECRET_LENGTH = 32;

function configurationError(message) {
  return Object.assign(new Error(message), { code: 'SECURITY_CONFIG_INVALID' });
}

export function validateSecurityConfiguration(environment = process.env) {
  const production = String(environment.NODE_ENV || '').toLowerCase() === 'production';
  if (!production) return { production: false, trustProxyHops: 0 };

  const csrfSecret = String(environment.CSRF_SECRET || '');
  const fingerprintSecret = String(environment.AUTH_FINGERPRINT_SECRET || '');
  const isPlaceholder = (value) => /(?:replace|change|example|sample|placeholder)/i.test(value);
  if (csrfSecret.length < MINIMUM_PRODUCTION_SECRET_LENGTH || isPlaceholder(csrfSecret)) {
    throw configurationError('CSRF_SECRET در Production باید حداقل ۳۲ نویسهٔ تصادفی و غیرنمونه داشته باشد.');
  }
  if (fingerprintSecret.length < MINIMUM_PRODUCTION_SECRET_LENGTH || isPlaceholder(fingerprintSecret)) {
    throw configurationError('AUTH_FINGERPRINT_SECRET در Production باید حداقل ۳۲ نویسهٔ تصادفی و غیرنمونه داشته باشد.');
  }
  if (csrfSecret === fingerprintSecret) {
    throw configurationError('CSRF_SECRET و AUTH_FINGERPRINT_SECRET باید مستقل باشند.');
  }

  const rawProxyHops = String(environment.TRUST_PROXY_HOPS || '');
  const trustProxyHops = Number(rawProxyHops);
  if (!/^\d+$/.test(rawProxyHops) || !Number.isInteger(trustProxyHops) || trustProxyHops < 1 || trustProxyHops > 3) {
    throw configurationError('TRUST_PROXY_HOPS در Production باید عدد صحیح بین ۱ تا ۳ باشد.');
  }
  return { production: true, trustProxyHops };
}

/**
 * نام کاربری مدیر سامانه، از یک جا.
 *
 * تا ۲۶ آبان ۱۴۰۵ سه جا این را می‌خواندند و پیش‌فرضشان یکی نبود: ساخت مدیر `owner` را
 * می‌ساخت و «مدیر سامانه کیست» و «حساب چه کسی حذف‌نشدنی است» دنبال `admin` می‌گشتند.
 * روی سروری که `ADMIN_USERNAME` نداشت، هر مالک دفتری با ساختن عضوی به نام `admin`
 * مدیر سامانه می‌شد: رویدادهای امنیتی، صندوق خطا، پلن همهٔ دفترها و حذف حساب دیگران.
 */
export function systemAdminUsername(environment = process.env) {
  return String(environment.ADMIN_USERNAME || 'owner').trim().toLowerCase();
}

export function csrfTokenFor(sessionToken) {
  if (!sessionToken) return '';
  return createHmac('sha256', runtimeCsrfSecret).update(String(sessionToken)).digest('base64url');
}

export function csrfTokenIsValid(sessionToken, suppliedToken) {
  if (!sessionToken || !suppliedToken) return false;
  const expected = Buffer.from(csrfTokenFor(sessionToken));
  const supplied = Buffer.from(String(suppliedToken));
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

function fingerprint(value) {
  const pepper = process.env.AUTH_FINGERPRINT_SECRET || runtimeCsrfSecret;
  return createHmac('sha256', pepper).update(String(value)).digest('hex');
}

export function requestFingerprint(address = '', userAgent = '') {
  return fingerprint(`network:${address}:${String(userAgent).slice(0, 240)}`);
}

/**
 * اثرانگشت شبکه بی‌مرورگر.
 *
 * اثرانگشت IP+User-Agent به‌تنهایی با عوض‌کردن User-Agent در هر تلاش دور زده می‌شد:
 * هر تلاش یک «شبکهٔ تازه» بود و قفل هشت‌تایی هرگز نمی‌رسید. این لایه فقط IP را می‌بیند
 * و سقفش بالاتر است (۴۰ در ۱۵ دقیقه) تا یک دفتر پشت یک IP مشترک با چند اشتباه
 * هم‌زمان قفل نشود.
 */
export function networkOnlyFingerprint(address = '') {
  return fingerprint(`network-only:${address}`);
}

/**
 * کوکی «دستگاه شناخته‌شده».
 *
 * قفل حساب (۲۰ خطا روی یک نام کاربری) را هر کسی که نام کاربری مالک را بداند
 * می‌توانست عمداً بزند و مالک را نیم ساعت بیرون نگه دارد. مرورگری که پیش‌تر با
 * همین کاربر درست وارد شده این کوکی امضاشده را دارد و قفل حساب جلویش را نمی‌گیرد؛
 * قفل‌های شبکه همچنان برایش هست. کوکی هیچ دسترسی‌ای نمی‌دهد: بی رمز درست، هیچ.
 */
export function deviceTokenFor(userId, nonce = randomBytes(18).toString('base64url')) {
  const mac = createHmac('sha256', process.env.AUTH_FINGERPRINT_SECRET || runtimeCsrfSecret).update(`device:${userId}:${nonce}`).digest('base64url');
  return `${nonce}.${mac}`;
}

export function deviceTokenIsValid(token, userId) {
  const [nonce, mac] = String(token || '').split('.');
  if (!userId || !nonce || !mac || nonce.length > 64) return false;
  const expected = Buffer.from(deviceTokenFor(userId, nonce).split('.')[1]);
  const supplied = Buffer.from(mac);
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

export function accountLoginFingerprint(username = '') {
  const normalized = String(username || '').trim().toLocaleLowerCase('en-US').slice(0, 160);
  return fingerprint(`account:${normalized || '<empty>'}`);
}

export function originMatchesHost(origin, host) {
  if (!origin || !host) return false;
  try { return new URL(origin).host === host; }
  catch { return false; }
}

export function passwordPolicy(password, username = '') {
  const value = String(password || '');
  if (value.length < 14) return { valid: false, message: 'رمز جدید باید حداقل ۱۴ نویسه باشد.' };
  if (value.length > 200) return { valid: false, message: 'رمز جدید بیش از حد طولانی است.' };
  if (username && value.toLocaleLowerCase('en-US').includes(String(username).toLocaleLowerCase('en-US'))) return { valid: false, message: 'رمز نباید شامل نام کاربری باشد.' };
  if (!/[\p{L}]/u.test(value) || !/\d/u.test(value)) return { valid: false, message: 'رمز باید دست‌کم یک حرف و یک عدد داشته باشد.' };
  return { valid: true, message: '' };
}

export function setSecurityHeaders(response, { production = false } = {}) {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Referrer-Policy', 'same-origin');
  response.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  response.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=(self)');
  response.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "script-src 'self'",
    // قلم از سرور خودمان است؛ هیچ دامنهٔ بیرونی در این سیاست نیست.
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "connect-src 'self'",
    "worker-src 'self' blob:",
  ].join('; '));
  if (production) response.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
}
