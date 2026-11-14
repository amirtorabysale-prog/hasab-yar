# مجوز کدها، قلم و تصویرها

سنجیده در ۲۳ آبان ۱۴۰۵. جدول‌های پایین را `node scripts/license-report.mjs` از `package-lock.json` می‌سازد. `test/licenses.test.js` هر بار نگه می‌دارد که بستهٔ production با مجوز ناسازگار یا نامشخص وارد نشود.

## خلاصه

- **کد خود حساب‌یار:** فایل مجوز ندارد، یعنی همهٔ حقوق محفوظ است و مخزن خصوصی است. اگر روزی بخشی منتشر شود، باید مجوز صریح بگیرد.
- **بسته‌های production** (آنچه به سرور یا مرورگر کاربر می‌رود): همه MIT، ISC یا BSD-3-Clause. این مجوزها استفادهٔ تجاری و بسته را اجازه می‌دهند و فقط نگه داشتن متن مجوز را می‌خواهند. بسته‌های سرور (Express، multer، compression و وابستگی‌هایشان) فقط روی سرور خودمان اجرا می‌شوند و به کسی توزیع نمی‌شوند. آنچه واقعاً به مرورگر کاربر می‌رود React، React DOM، scheduler و lucide-react است. ساخت Vite یادداشت مجوز آن‌ها را از بسته حذف می‌کند (سنجیده شد)، پس متن کامل مجوزشان جدا در `public/third-party-licenses.txt` همراه برنامه سرو می‌شود و از «تنظیمات › حریم خصوصی» پیوند دارد. با افزودن بستهٔ تازه به فرانت، این فایل باید دوباره ساخته شود؛ آزمون `test/licenses.test.js` نبودنش را می‌گیرد.
- **ابزار ساخت و آزمون:** همه آزاد، جز `lightningcss` با MPL-2.0. این ابزار فقط هنگام ساخت اجرا می‌شود و توزیع نمی‌شود. MPL-2.0 فقط تغییر در فایل‌های خود آن بسته را مشمول انتشار می‌کند و ما تغییری در آن نداده‌ایم.
- **قلم:** Vazirmatn نسخهٔ 33.0.3، مجوز SIL Open Font License 1.1 (OFL). استفادهٔ تجاری و توزیع همراه برنامه آزاد است، به شرط همراه بودن متن مجوز: `public/fonts/Vazirmatn-OFL.txt`. فروش خود قلم به‌تنهایی مجاز نیست.
- **آیکون‌ها:** `lucide-react`، مجوز ISC.
- **تصویرها:** تنها تصویر برنامه `public/icons/icon.svg` است که برای همین پروژه ساخته شده. هیچ عکس، تصویر آماده یا لوگوی شخص ثالث در مخزن نیست.
- **دادهٔ آزمون:** ساختگی است. دادهٔ واقعی مشتری در مخزن نیست.

## آنچه باز است

- اگر قلم تجاری (IRANYekanX یا IRANSansX) جای Vazirmatn بیاید، مجوز وب آن باید خریده و همین‌جا ثبت شود (پرسش ۵ در `docs/projects/readiness/README.md`).
- نام و نشان «حساب‌یار» ثبت نشده است؛ نام نهایی هنوز تصمیم کاربر است.

## جدول‌ها

بسته‌های production: 85؛ ابزار ساخت و آزمون: 132

| مجوز | production | ابزار ساخت |
|---|---|---|
| MIT | 79 | 101 |
| ISC | 5 | 11 |
| BSD-3-Clause | 1 | 1 |
| MPL-2.0 | 0 | 12 |
| Apache-2.0 | 0 | 5 |
| CC-BY-4.0 | 0 | 1 |
| 0BSD | 0 | 1 |

| بستهٔ production | نسخه | مجوز |
|---|---|---|
| accepts | 2.0.0 | MIT |
| append-field | 1.0.0 | MIT |
| body-parser | 2.4.0 | MIT |
| busboy | 1.6.0 | MIT |
| bytes | 3.1.2 | MIT |
| call-bind-apply-helpers | 1.0.2 | MIT |
| call-bound | 1.0.4 | MIT |
| compressible | 2.0.18 | MIT |
| compression | 1.8.2 | MIT |
| content-disposition | 2.0.1 | MIT |
| content-type | 2.1.0 | MIT |
| cookie | 0.7.2 | MIT |
| cookie-signature | 1.2.2 | MIT |
| debug | 2.6.9 | MIT |
| debug | 4.4.3 | MIT |
| depd | 2.0.0 | MIT |
| destroy | 1.2.0 | MIT |
| dunder-proto | 1.0.1 | MIT |
| ee-first | 1.1.1 | MIT |
| encodeurl | 2.0.0 | MIT |
| es-define-property | 1.0.1 | MIT |
| es-errors | 1.3.0 | MIT |
| es-object-atoms | 1.1.2 | MIT |
| escape-html | 1.0.3 | MIT |
| etag | 1.8.1 | MIT |
| express | 5.3.0 | MIT |
| finalhandler | 2.1.1 | MIT |
| forwarded | 0.2.0 | MIT |
| fresh | 2.0.0 | MIT |
| function-bind | 1.1.2 | MIT |
| get-intrinsic | 1.3.0 | MIT |
| get-proto | 1.0.1 | MIT |
| gopd | 1.2.0 | MIT |
| has-symbols | 1.1.0 | MIT |
| hasown | 2.0.4 | MIT |
| http-errors | 2.0.1 | MIT |
| iconv-lite | 0.7.3 | MIT |
| inherits | 2.0.4 | ISC |
| ipaddr.js | 1.9.1 | MIT |
| is-promise | 4.0.0 | MIT |
| lucide-react | 1.64.0 | ISC |
| math-intrinsics | 1.1.0 | MIT |
| media-typer | 1.1.1 | MIT |
| media-typer | 0.3.0 | MIT |
| merge-descriptors | 2.0.0 | MIT |
| mime-db | 1.54.0 | MIT |
| mime-db | 1.52.0 | MIT |
| mime-types | 3.0.2 | MIT |
| mime-types | 2.1.35 | MIT |
| ms | 2.0.0 | MIT |
| ms | 2.1.3 | MIT |
| multer | 2.5.0 | MIT |
| negotiator | 0.6.4 | MIT |
| negotiator | 1.1.0 | MIT |
| object-inspect | 1.13.4 | MIT |
| on-finished | 2.4.1 | MIT |
| on-headers | 1.1.0 | MIT |
| once | 1.4.0 | ISC |
| parseurl | 1.3.3 | MIT |
| path-to-regexp | 8.4.2 | MIT |
| proxy-addr | 2.0.8 | MIT |
| qs | 6.16.1 | BSD-3-Clause |
| range-parser | 1.3.0 | MIT |
| raw-body | 3.0.2 | MIT |
| react | 19.3.1 | MIT |
| react-dom | 19.3.1 | MIT |
| router | 2.2.0 | MIT |
| safe-buffer | 5.2.1 | MIT |
| safer-buffer | 2.1.2 | MIT |
| scheduler | 0.28.0 | MIT |
| send | 1.2.1 | MIT |
| serve-static | 2.2.1 | MIT |
| setprototypeof | 1.2.0 | ISC |
| side-channel | 1.1.1 | MIT |
| side-channel-list | 1.0.1 | MIT |
| side-channel-map | 1.0.1 | MIT |
| side-channel-weakmap | 1.0.2 | MIT |
| statuses | 2.0.2 | MIT |
| streamsearch | 1.1.0 | MIT |
| toidentifier | 1.0.1 | MIT |
| type-is | 1.6.18 | MIT |
| type-is | 2.1.0 | MIT |
| unpipe | 1.0.0 | MIT |
| vary | 1.1.2 | MIT |
| wrappy | 1.0.2 | ISC |

