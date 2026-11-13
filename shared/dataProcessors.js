/**
 * سرویس‌های بیرونی که دادهٔ کاربر به آن‌ها می‌رسد. یک منبع برای صفحهٔ حریم خصوصی،
 * سند `docs/projects/readiness/data-flows.md` و آزمون.
 *
 * هر سرویس تازه‌ای که در `server/` با `fetch` صدا زده شود باید این‌جا بیاید؛ آزمون
 * `test/data-processors.test.js` دامنه‌های درون کد را با این فهرست می‌سنجد.
 */
export const DATA_PROCESSORS = Object.freeze([
  Object.freeze({
    id: 'openai', name: 'OpenAI', hosts: Object.freeze(['api.openai.com']),
    purpose: 'تبدیل صدا به متن، فهم جمله، خواندن تصویر رسید، پیشنهاد سند در صف حسابدار',
    data: 'صدای ضبط‌شده برای ثبت، متن جمله، تصویر رسید؛ در پیشنهاد سند: متن رویداد، نام حساب‌ها، نام اشخاص و کالاهای دفتر و ماندهٔ حساب‌های مرتبط',
    retention: 'درخواست‌ها با store: false فرستاده می‌شوند (پاسخ برای استفادهٔ بعدی نگه داشته نمی‌شود). نگهداری کوتاه‌مدت برای پایش سوءاستفاده طبق سیاست خود OpenAI است.',
    training: 'طبق شرایط API، برای آموزش مدل استفاده نمی‌شود.',
  }),
  Object.freeze({
    id: 'gemini', name: 'Google Gemini', hosts: Object.freeze(['generativelanguage.googleapis.com']),
    purpose: 'جایگزین تبدیل صدا به متن و فهم جمله، وقتی سرویس اول در دسترس نیست',
    data: 'صدای ضبط‌شده برای ثبت و متن جمله؛ در پیشنهاد سند همان داده‌های بالا',
    retention: 'طبق سیاست Google برای Gemini API.',
    training: 'به نوع حساب بستگی دارد: در حساب پولی برای آموزش استفاده نمی‌شود؛ در حساب رایگان ممکن است استفاده شود.',
  }),
  Object.freeze({
    id: 'railway', name: 'Railway', hosts: Object.freeze([]),
    purpose: 'میزبانی برنامه و پایگاه‌داده',
    data: 'همهٔ دادهٔ برنامه، روی سرورهای خارج از ایران',
    retention: 'تا وقتی سرویس فعال است.',
    training: 'ندارد.',
  }),
]);
