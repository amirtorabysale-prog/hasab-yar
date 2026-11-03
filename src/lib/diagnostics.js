// آخرین خطاهای همین نشست، برای پیوست «گزارش مشکل».
//
// کاربر معمولاً نمی‌داند کدام درخواست شکست خورد؛ این حافظهٔ کوچک ده خطای آخر را
// نگه می‌دارد: درخواست ناموفق به سرور (مسیر بی‌پرس‌وجو، وضعیت، کد، پیام) و خطای
// اسکریپت صفحه. بدنهٔ درخواست — مبلغ، نام طرف حساب — هرگز این‌جا نمی‌آید.

const MAX_ERRORS = 10;
const errors = [];

const clip = (value, max) => String(value ?? '').slice(0, max);

export function recordClientError(entry = {}) {
  errors.push({
    at: new Date().toISOString(),
    kind: clip(entry.kind || 'error', 20),
    method: clip(entry.method, 10),
    // پرس‌وجو ممکن است جست‌وجوی کاربر را داشته باشد؛ فقط مسیر می‌ماند.
    path: clip(String(entry.path || '').split('?')[0], 200),
    status: Number.isFinite(Number(entry.status)) ? Number(entry.status) : null,
    code: clip(entry.code, 60),
    message: clip(entry.message, 300),
  });
  if (errors.length > MAX_ERRORS) errors.splice(0, errors.length - MAX_ERRORS);
}

export function recentClientErrors() {
  return errors.map((item) => ({ ...item }));
}

let installed = false;
/** خطای اسکریپت و Promise ردشده‌ای که کسی نگرفت؛ یک بار نصب می‌شود. */
export function installErrorCapture(win = typeof window === 'undefined' ? null : window) {
  if (installed || !win) return;
  installed = true;
  win.addEventListener('error', (event) => {
    // خطای بارگذاری تصویر یا اسکریپت هدف دارد و پیام ندارد؛ فقط خطای اجرا.
    if (!event?.message) return;
    recordClientError({ kind: 'script', message: event.message, path: event.filename ? `${event.filename}:${event.lineno || 0}` : '' });
  });
  win.addEventListener('unhandledrejection', (event) => {
    const reason = event?.reason;
    recordClientError({ kind: 'promise', message: reason?.message || String(reason || ''), code: reason?.code, status: reason?.status });
  });
}

/** زمینهٔ فنی که همراه گزارش می‌رود و در برگه به کاربر نشان داده می‌شود. */
export function reportContext({ trigger = 'button', experience = '' } = {}) {
  const win = typeof window === 'undefined' ? null : window;
  return {
    path: win ? `${win.location.pathname}${win.location.hash || ''}` : '',
    viewport: win ? `${win.innerWidth}×${win.innerHeight}` : '',
    online: typeof navigator === 'undefined' ? null : navigator.onLine !== false,
    theme: win?.document?.documentElement?.dataset?.theme || '',
    experience,
    language: typeof navigator === 'undefined' ? '' : navigator.language || '',
    trigger,
    errors: recentClientErrors(),
  };
}
