# حساب‌یار — سند مرجع و تحویل پروژه

**آخرین به‌روزرسانی:** ۲۰ آبان ۱۴۰۵ / ۱۱ نوامبر ۲۰۲۶ — همراه با commit مرتب‌سازی پوشه‌ها پس از `a7c1c4e`

**مخاطب:** هر انسان یا هوش مصنوعی که کار را بی‌دسترسی به گفت‌وگوهای قبلی ادامه می‌دهد.

**چطور ساخته شد:** همهٔ عددها، مسیرها و نام‌های این سند در همان روز از خود مخزن، `git`، `/api/health` سایت و حافظهٔ جلسه‌های Claude Code
بیرون کشیده شده است. هرجا چیزی سنجیده نشد، صریحاً با برچسب **«سنجیده نشد»** آمده است.

**قاعدهٔ نگهداری:** هر تغییر مهم معماری، استقرار، امنیت یا تصمیم محصول باید همین‌جا هم ثبت شود. ریز کار روزانه در
[`docs/project-progress.md`](docs/project-progress.md) می‌رود.

---

## فهرست مطالب

1. [معرفی و اهداف پروژه](#۱-معرفی-و-اهداف-پروژه)
2. [وضعیت فعلی پروژه](#۲-وضعیت-فعلی-پروژه)
3. [معماری و ساختار فنی](#۳-معماری-و-ساختار-فنی)
4. [ساختار کدها](#۴-ساختار-کدها)
5. [تغییرات و سوابق توسعه](#۵-تغییرات-و-سوابق-توسعه)
6. [ابزارها و سرویس‌ها](#۶-ابزارها-و-سرویسها)
7. [اجرا و توسعه از صفر](#۷-اجرا-و-توسعه-از-صفر)
8. [استقرار و انتشار](#۸-استقرار-و-انتشار)
9. [مشکلات و چالش‌ها](#۹-مشکلات-و-چالشها)
10. [تصمیم‌ها و محدودیت‌ها](#۱۰-تصمیمها-و-محدودیتها)
11. [امنیت و اطلاعات حساس](#۱۱-امنیت-و-اطلاعات-حساس)
12. [برنامهٔ ادامهٔ توسعه](#۱۲-برنامهٔ-ادامهٔ-توسعه)
13. [نکته‌های مهم برای جانشین](#۱۳-نکتههای-مهم-برای-جانشین)
14. [راهنمای تحویل پروژه به توسعه‌دهنده یا هوش مصنوعی جدید](#۱۴-راهنمای-تحویل-پروژه-به-توسعهدهنده-یا-هوش-مصنوعی-جدید)
15. [پیوست: نقشهٔ سندها](#۱۵-پیوست-نقشهٔ-سندها)

**برچسب‌های وضعیت در این سند:**

| برچسب | معنا |
|---|---|
| **ساخته** | کد روی `main` هست |
| **آزموده** | آزمون خودکار در `test/` دارد و سبز است |
| **روی سایت** | روی Railway دیپلوی شده و دست‌کم یک بار روی سایت واقعی سنجیده شده |
| **ایده** | هنوز کدی ندارد |

---

## ۱. معرفی و اهداف پروژه

### حساب‌یار چیست

حساب‌یار یک اپ وب فارسی (PWA، راست‌به‌چپ) برای ثبت رویدادهای مالی با زبان طبیعی است: صدا، متن، عکس رسید و پیامک بانک.
سیستم هر گفته را به **سند حسابداری دوطرفهٔ متوازن** تبدیل می‌کند، و این کار را با پارسر قطعی، قاعده و در صورت نیاز AI انجام می‌دهد.
خروجی به نرم‌افزار حسابداری «پارسیان» و به اکسل منتقل می‌شود.

### مسیر شکل‌گیری

| دوره | پوزیشن |
|---|---|
| مرداد تا شهریور ۱۴۰۵ (اوت ۲۰۲۶) | «دفتر مالی صوتی» برای صاحب مغازه و کسب‌وکار کوچک: دخل‌وخرج با صدا |
| از ۵ شهریور ۱۴۰۵ (۲۷ اوت ۲۰۲۶) | **تغییر جهت مصوب:** مشتری هدف **دفتر حسابداری** است (سند: [`docs/firm-roadmap.md`](docs/firm-roadmap.md)) |

مدل کار مشتری هدف: دفتر حسابداری کمک‌حسابدار به شرکت مشتری می‌فرستد. ثبت روزانه آن‌جا زده می‌شود، و فایل‌ها در دفتر برای
مالیات، سامانهٔ مؤدیان و حسابرسی کنترل می‌شوند.

**جملهٔ فروش مصوب:**

> مدرک و ثبت روزانه در محل مشتری با عکس و صدا جمع می‌شود، در دفتر شما کنترل و تأیید می‌شود، و به‌صورت سند متوازن و قابل‌ردیابی وارد نرم‌افزار اصلی شما می‌شود.

**مدل درآمد هدف:** ماهانه به‌ازای هر پروندهٔ فعال. هیچ قیمت یا قراردادی هنوز اجرا نشده است.

**معیار هر قابلیت تازه:** «آیا دفتر حسابداری با ۵۰ پرونده بابتش پول می‌دهد؟» صدا و OCR مزیت پنهان‌اند، نه خود محصول.

### فلسفهٔ فنی (غیرقابل مذاکره)

1. **غلط بی‌صدا بدترین خطاست.** هر حدس سیستم باید پرچم بخورد یا پرسیده شود. هیچ عددی بی‌تأیید صریح کاربر ثبت نمی‌شود.
2. **مدل زبانی مبلغ را نمی‌نویسد.** مبلغ فقط از پارسر قطعی `shared/parser.js` می‌آید. AI ساختار و معنا را پیشنهاد می‌دهد و سرور آن را قطعی اعتبارسنجی می‌کند.
3. **حدس نزن.** وقتی واقعیتی از متن یا دفتر درنمی‌آید، سیستم می‌پرسد یا مورد را به صف حسابدار می‌فرستد.
   - درآمد یا هزینهٔ حدسی ممنوع است.
   - ردیف نقدی برای پولی که جابه‌جا نشده ممنوع است.
4. **اصلاح برای کل خانوادهٔ رویداد است، نه یک جمله** (بخش ۱۰ و `CLAUDE.md`).
5. **قاعده با «نقش» حساب کار می‌کند، نه کد حساب.** هر دفتر کدینگ خودش را دارد.

### قابلیت‌ها (خلاصه؛ فهرست کامل در [`README.md`](README.md))

- ورود: صدا (زنده در Chrome، OpenAI Realtime، فایل WAV)، متن، OCR رسید، پیامک بانک و ثبت دستی و انبوه کیبوردی.
- فهم رویداد با AI (`event-understanding/v1`): پرسش و پاسخ، پیش‌نمایش سند و بعد ثبت.
- دفتر کل دوطرفه با کدینگ گروه/کل/معین/تفصیلی، مرکز هزینه، شمارهٔ سند ترتیبی و گردش ثبت‌کننده/کنترل‌کننده.
- اشخاص، طلب و بدهی، فاکتور، چک (چرخهٔ کامل)، تنخواه، حقوق و پرسنل، انبار (میانگین موزون)، تولید، دارایی ثابت و استهلاک، و ارزش افزوده.
- گزارش‌ها: ترازنامه، سود و زیان، جریان وجوه نقد، حقوق مالکانه، تراز ۲ تا ۸ ستونی، روزنامه، کل، معین، کارت حساب و گزارش سنی.
- بستن سال مالی (سند موقت، اختتامیه و افتتاحیه) و سال مالی دلخواه.
- پل پارسیان:
  - خواندن بکاپ `.bak` (SQL Server 2000) بی‌نصب SQL Server؛
  - ساخت فایل «انتقال اسناد» (Access MDB).
- پل اکسل: خروجی xlsx/CSV و ورود کدینگ و مانده.
- چند دفتر جدا، نقش‌ها، میز کار دفتر حسابداری، صف حسابدار با «تحلیل کن» (AI)، همکاری مالک و حسابدار، DNA مالی، یادگیری از اصلاح و سابقه، پشتیبان رمزگذاری‌شده و گزارش مشکل.

### چشم‌انداز نهایی

یازده فاز مصوب (۰ تا ۱۰) در [`docs/firm-roadmap.md`](docs/firm-roadmap.md):

- پورتال سبک صاحب کسب‌وکار، که فقط عکس و صدا می‌فرستد و به پرسش حسابدار جواب می‌دهد؛
- سامانهٔ مؤدیان؛
- امنیت و مقیاس برای ده‌ها پرونده؛
- صفحهٔ عمومی محصول.

---

## ۲. وضعیت فعلی پروژه

**عکس لحظه‌ای (۱۱ نوامبر ۲۰۲۶):**

| مورد | مقدار | چطور سنجیده شد |
|---|---|---|
| آخرین commit کد | `a7c1c4e` (پس از آن فقط این سند و مرتب‌سازی پوشه‌ها) | `git log` |
| نسخهٔ روی سایت | `a7c1c4e8507d…` | `GET /api/health` → `release.sha` در همین روز |
| شمار commitها | ۸۱۲ (از ۳۰ مرداد ۱۴۰۵ / ۲۱ اوت ۲۰۲۶) | `git rev-list --count HEAD` |
| فایل‌های آزمون | ۲۶۶ فایل `test/*.test.js` | `ls` |
| نتیجهٔ آزمون | ۲۶۷۶ آزمون: ۲۶۷۵ گذشت، ۱ رد شده (skip)، **۰ شکست**؛ حدود ۴٫۸ دقیقه | `npm test` در ۱۱ نوامبر |
| همگامی با GitHub | `main` و همهٔ شاخه‌های محلی، صفر commit جلو و عقب از `origin` | `git rev-list` |

### ۲-۱. وضعیت فازهای مصوب

| فاز | عنوان | وضعیت | شاهد |
|---|---|---|---|
| ۰ | قفل کیفیت صدا (دائمی) | جاری؛ دروازهٔ merge است | آزمون‌های `voice-*`، `parser`، `realtime-speech` |
| ۱ | میز کار دفتر حسابداری | ساخته، آزموده، روی سایت | `server/firm.js`، `src/features/firm/` |
| ۲ | کدینگ استاندارد، تفصیلی شناور، مرکز هزینه | ساخته، آزموده، روی سایت | `server/chartOfAccounts/` |
| ۳ | ثبت انبوه کیبوردی، گردش تأیید، شمارهٔ سند | ساخته، آزموده، روی سایت | `server/journalWorkflow.js`، `JournalEntrySheet.jsx` |
| ۴ | مدیریت چک | ساخته، آزموده، روی سایت (۷ آبان) | `server/accounting/cheques.js`، `server/parsianCheques.js` |
| ۵ | پل دوطرفهٔ اکسل و پارسیان | ساخته؛ فایل انتقال **در پارسیان واقعی نشست** (۷ شهریور) | `server/parsianAccessFile.js`، `docs/excel-and-parsian-bridge.md` |
| ۶ | صورت‌های مالی و بستن سال | بیشترش ساخته؛ هر دو معیار پذیرش برقرار | `server/accounting/reports.js`، `yearClose.js` |
| ۷ | امنیت دفتری و مقیاس (2FA، نشست‌ها، PITR) | **شروع نشده** | — |
| ۸ | سامانهٔ مؤدیان | **شروع نشده** (فقط جدول‌های مالیاتی مدیریتی و خواندن سابقهٔ مؤدیان از بکاپ) | پیش‌شرط: شریک حقوقی |
| ۹ | حقوق، دارایی ثابت | بخشی: پرسنل، حقوق، استهلاک ساخته؛ لیست بیمه، مالیات حقوق، FIFO، چندانبار و ارز نه | `server/payroll.js`، `server/accounting/depreciation.js` |
| ۱۰ | پورتال مشتری و صفحهٔ عمومی | **شروع نشده** | سایت کاملاً پشت ورود است |

### ۲-۲. باقی‌ماندهٔ فاز ۶

- ایمپورت اکسل طرف‌حساب و کالا؛
- تفکیک موجودی مواد و کالای ساخته‌شده، و جذب دستمزد و سربار در بهای تولید؛
- آزمون بستن واقعی ۱۴۰۳ روی دفتر آزمایشی بکاپ دوم. این آزمون منتظر تأیید کاربر است.

### ۲-۳. موتور فهم رویداد (کار ۱۲ تا ۱۵ آبان)

**آزمون معیار:** ۱۰۰ گفتهٔ واقعی روی دفتری که از بکاپ واقعی مشتری پر شده. این آزمون روی سایت و از کش مدل اجرا شد و هیچ سندی ثبت نکرد.

| دور | تاریخ | نتیجه |
|---|---|---|
| ۱ | ۱۲ آبان | ۳۴ درست |
| ۲ | ۱۴ آبان | ۶۵ درست |
| پس از اصلاح خانوادگی | ۱۴ آبان | ۹۴ درست |
| ۳ | ۱۵ آبان (روی `de61abe`) | ۷۱ آماده، ۲۳ حسابدار، ۱ منتظر جواب، ۵ بی‌سند |

معیار دورها یکی نیست. «آماده» در دور سوم یعنی سند ساخته شد، و رفتن به حسابدار هم در بیشتر موارد رفتار درست است.
جزئیات مورد به مورد بیرون از مخزن است، چون نام‌های واقعی دارد: `data/live-tests/live100-1405-08-12/`.

### ۲-۴. کارهای نیمه‌تمام و منتظر تصمیم

جزئیات در بخش ۱۲.

- **مسیر بی‌AI:** پرسش «نقد یا نسیه؟» ندارد. مورد بی‌ردیف نقدی به صف حسابدار می‌رود.
- **دو اصلاح در کد هست ولی روی سایت آزموده نشد**، چون اعتبار OpenAI در ۱۳ آبان تمام شد:
  - «تحلیل کن» تومانی در دفتر ریالی (`9ff93f9`)؛
  - تطبیق «نقش حساب» در پیشنهاد AI (`a8a551b`، `ec88f97`).
- **منتظر داوری کاربر:** A008/A010، A072 (حساب بدهی ارزش افزودهٔ پارسیان)، A078.
- **دفترهای قدیمی:** دفتری که بکاپش پیش از `de61abe` وارد شده، گروه کالای پارسیان ندارد. اثر ورود دوباره روی سندها **سنجیده نشد**.

### ۲-۵. آزمون امروز

`npm test` در ۱۱ نوامبر روی همین کد: ۲۶۷۶ آزمون، ۰ شکست، ۱ skip.
اگر عددی جز «۰ شکست» دیدی، پیش از هر کار تازه آن را بررسی کن.

---

## ۳. معماری و ساختار فنی

### ۳-۱. پشتهٔ فنی

| لایه | فناوری | نسخه (`package.json`) |
|---|---|---|
| زبان | JavaScript (ESM، `"type": "module"`)، بی TypeScript | — |
| اجرا | Node.js | `>=22.5.0` (برای `node:sqlite`)؛ CI روی ۲۲ |
| سرور | Express | `^5.3.0` |
| بارگذاری فایل | multer | `^2.4.0` |
| دیتابیس | SQLite از طریق `node:sqlite` (`DatabaseSync`)؛ بی ORM | داخلی Node |
| رابط | React | `^19.3.1` |
| ساخت رابط | Vite + `@vitejs/plugin-react` | `^8.3.5` |
| استایل | Tailwind CSS 3 + PostCSS + autoprefixer؛ فونت Vazirmatn | `^3.4.17` |
| آیکون | lucide-react | `^1.64.0` |
| آزمون | `node --test` (بی Jest یا Vitest) | داخلی Node |
| PWA | `public/sw.js`، `public/manifest.webmanifest` | — |

وابستگی‌ها عمداً کم است. هیچ کتابخانه‌ای برای خواندن SQL Server، Access یا xlsx نصب نیست؛ هر سه دست‌نویس‌اند:

- `server/parsianBackup.js`
- `server/parsianAccessFile.js`
- `server/spreadsheet.js`

### ۳-۲. نمای کلی

```
مرورگر (React PWA، src/)
   │  fetch به /api/*  (کوکی نشست HttpOnly + هدر CSRF + هدر x-workspace-id)
   ▼
Express (server/index.js) ──► server/routes/*.js ──► منطق دامنه (server/*.js، shared/*.js)
   │                                                    │
   │                                                    ├─► SQLite کنترل: DATABASE_PATH  (کاربران، نشست‌ها، فهرست دفترها)
   │                                                    └─► SQLite هر دفتر: data/workspaces/<workspaceId>.sqlite
   │
   ├─► OpenAI: گفتار به متن، Realtime، فهم رویداد، «تحلیل کن»، OCR
   └─► Gemini: پشتیبان صدا و جایگزین مدل فهم و بررسی، وقتی کلید OpenAI نیست
```

- پوشهٔ `shared/` میان مرورگر و سرور مشترک است. پارسر در مرورگر برای متن تایپی اجرا می‌شود و روی سرور برای صدا.
- در production، Express خروجی `dist/` را هم سرو می‌کند:
  - `index.html` و `sw.js` با `no-cache`؛
  - `/assets/*` با `immutable` به مدت یک سال.

### ۳-۳. زنجیرهٔ اصلی: از گفتار تا سند

```
صدا ──► Chrome Web Speech (نمایش زنده)  +  OpenAI Realtime gpt-live-transcribe (WebRTC، src/lib/realtimeSpeech.js)
     └─► در صورت شکست: WAV ──► server/voice.js ──► gpt-transcribe ──(پشتیبان)──► Gemini
متن ──► shared/parser.js  (parseFinancialText: مبلغ، جهت، دسته، طرف، بانک، تاریخ؛ قطعی و محلی)
     ──► src/App.jsx routeIntent  (تنخواه، چک، انتقال، تسویه، فاکتور، سرمایه، چندمبلغی، بی‌مبلغ)
     │
     ├── مسیر بی‌AI ──► POST /api/transactions/preview ──► کارت تأیید (CaptureSheets.jsx)
     │                ──► server/db/transactions/recording.js ──► shared/transactionEvent.js
     │                ──► normalizeFinancialEvent ──► shared/accountingDecision.js (decide)
     │                ──► shared/guards.js (نگهبان‌ها) ──► recordFinancialEvent ──► journal_entries/lines
     │
     ├── مسیر فهم با AI (کلید «همه را اول AI بفهمد» = mode active + scope all + engineV2)
     │      POST /api/understanding/cases ──► server/eventUnderstandingAi.js (قرارداد event-understanding/v1، کش)
     │      ──► shared/eventUnderstanding.js (اعتبارسنجی قطعی) ──► shared/understandingPlan.js (اجزا، پرسش‌ها)
     │      ──► server/understandingResolve.js (طرف حساب، بانک، سند باز) ──► پرسش و پاسخ ──► پیش‌نمایش ──► همان مسیر ثبت
     │
     └── صف حسابدار (هر چیز مبهم) ──► «تحلیل کن»: server/accountingReviewAi.js
            ابتدا قاعده‌های محلی (model = 'nature-rules-v1'، shared/reviewRuleProposals.js)
            سپس مدل؛ خروجی = سطرهای سند ──► نگهبان‌ها ──► تأیید حسابدار
```

**موتور اطمینان** (`shared/confidenceEngine.js`):

| اطمینان | مسیر |
|---|---|
| ۹۵٪ و بالاتر | ثبت خودکار |
| ۸۰ تا ۹۵٪ | تأیید ساده |
| زیر ۸۰٪ | صف حسابدار |

- مانع ساختاری (جهت مبهم، نبود نام دارایی) بر عدد مقدم است.
- فاکتور، آورده، دارایی ثابت و استهلاک هرگز خودکار ثبت نمی‌شوند.

شرح کامل: [`docs/architecture-layers.md`](docs/architecture-layers.md) و [`docs/ai-event-understanding.md`](docs/ai-event-understanding.md).

### ۳-۴. دیتابیس

دو سطح دیتابیس داریم:

1. **کنترل:** فایل `DATABASE_PATH` (پیش‌فرض `./data/hesab-yar.sqlite`). کاربران، نشست‌ها، دفترها، اعضا و پلن‌ها در این فایل‌اند.
2. **هر دفتر:** فایل `data/workspaces/<id>.sqlite` کنار فایل کنترل. هر دفتر کاملاً جداست
   (`server/db/core.js` → `runInWorkspace`، `activeWorkspaceDatabase`).

- **Schema:** با `CREATE TABLE IF NOT EXISTS` و migrationهای افزایشی در `server/db/schema.js` و ماژول‌های `server/db/*.js` ساخته می‌شود. ابزار migration جدا نداریم.
- **جدول‌ها:** حدود ۱۰۰ جدول. گروه‌های اصلی:
  - دفتر کل: `chart_accounts`، `ledger_accounts`، `journal_entries`، `journal_lines`، `analytic_accounts`، `cost_centers`، `accounting_periods`، `fiscal_year_closings`، `year_close_*`؛
  - رویداد: `financial_events`، `financial_event_audit`، `accounting_decisions`، `transactions`، `recognition_schedule_items`؛
  - فهم و بررسی: `understanding_cases`، `understanding_extractions` (کش مدل)، `accounting_review_ai`، `accounting_review_messages`، `accountant_intakes`؛
  - تجاری: `contacts`، `invoices`، `invoice_items`، `invoice_payments`، `obligations`، `cheques`، `cheque_events`، `products`، `stock_movements`، `production_runs`؛
  - خزانه: `accounts`، `bank_statement_*`، `bank_sms_*`، `petty_cash_funds`، `daily_closings`؛
  - حقوق: `employees`، `payroll_runs`، `payroll_lines`؛
  - پارسیان: `parsian_*` (ورود، فاکتورهای بایگانی، چک ضمانت، فرمول تولید، کارت تماس، سابقهٔ مؤدیان)؛
  - یادگیری: `learnings`، `ai_lessons`، `history_lessons`، `topic_promotions`، `automation_rules`؛
  - سیستم: `users`، `sessions`، `auth_attempts`، `audit_log`، `provider_usage`، `voice_metrics`، `problem_reports`، `pilot_*`.
- **واحد مبلغ:**
  - نسخهٔ ۱ مبلغ را به **تومان** ذخیره می‌کرد.
  - دفتر ریالی از ورود بکاپ پارسیان آمد (`setLedgerAmountUnit('rial')`).
  - هر کدی که مبلغ می‌خواند یا به AI می‌دهد، باید واحد دفتر را بداند (بخش ۹، ریشهٔ ۳).

### ۳-۵. API

همهٔ مسیرها زیر `/api` و در `server/routes/` هستند. حفاظ‌ها در `server/index.js` است: احراز، CSRF، انتخاب دفتر و نقش.
`GET /api/health` بی‌ورود است و `{ok, release:{sha}, voicePipeline}` برمی‌گرداند.

| فایل route | پیشوندها |
|---|---|
| `account.js` | `/api/auth`، `/api/workspace`، `/api/workspaces` |
| `capture.js` | `/api/parse`، `/api/transactions`، `/api/voice` |
| `understanding.js` | `/api/understanding` (cases، answers، dismiss) |
| `review.js` | `/api/financial-events` (review-queue، ai-proposal)، `/api/ai-lessons`، `/api/learnings`، `/api/automation-*`، `/api/confirmations` |
| `accounting.js` | `/api/accounting`، `/api/approval-requests`، `/api/fixed-assets`، `/api/timing-contracts` |
| `chart.js` | `/api/chart`، `/api/import` (از جمله بکاپ پارسیان)، `/api/topics` |
| `ledger.js` | `/api/contacts`، `/api/invoices`، `/api/obligations`، `/api/products`، `/api/inventory`، `/api/production`، `/api/receipts`، `/api/recurring` |
| `treasury.js` | `/api/accounts`، `/api/bank-sms`، `/api/cheques`، `/api/petty-cash`، `/api/reconciliation`، `/api/closings`، `/api/capital-entries` |
| `taxAndPayroll.js` | `/api/tax`، `/api/tax-assistant`، `/api/tax-knowledge`، `/api/payroll` |
| `transfer.js` | `/api/accountant-transfer` (فایل پارسیان و CSV)، `/api/collaboration` |
| `home.js` | `/api/bootstrap`، `/api/overview`، `/api/insights`، `/api/alerts`، `/api/ask`، `/api/reports`، `/api/firm`، `/api/financial-dna`، `/api/settings`، … |
| `system.js` | `/api/backups` |
| `problemReports.js`، `siteSections.js`، `pilot.js` | گزارش مشکل، بخش‌های سایت، پایلوت دفتر |

### ۳-۶. سرویس‌های بیرونی در زمان اجرا

| سرویس | کاربرد | فایل | مدل پیش‌فرض (متغیر) |
|---|---|---|---|
| OpenAI | گفتار به متن | `server/openai.js` | `gpt-transcribe` (`OPENAI_TRANSCRIBE_MODEL`) |
| OpenAI Realtime | تایپ زنده | `server/openaiRealtime.js` | `gpt-live-transcribe` (`OPENAI_REALTIME_TRANSCRIBE_MODEL`) |
| OpenAI | فهم رویداد | `server/eventUnderstandingAi.js` | `gpt-5.4-mini` (`OPENAI_UNDERSTANDING_MODEL` ← `OPENAI_REVIEW_MODEL`) |
| OpenAI | «تحلیل کن» صف حسابدار | `server/accountingReviewAi.js` | `gpt-5.4-mini` (`OPENAI_REVIEW_MODEL`) |
| OpenAI | OCR رسید | `server/receiptOcr.js` | `gpt-5.4-mini` (`RECEIPT_OCR_MODEL`) |
| Gemini | پشتیبان صدا | `server/gemini.js` | `gemini-3.7-flash` (`GEMINI_MODEL`) |
| Gemini | جایگزین فهم و بررسی، اگر کلید OpenAI نباشد | همان دو فایل | `gemini-2.5-flash` (`GEMINI_UNDERSTANDING_MODEL`، `GEMINI_REVIEW_MODEL`) |

- خطای ۴۲۹ در `server/aiProviderLimit.js` جدا می‌شود: «اعتبار تمام شد» (`insufficient_quota`) از «محدودیت موقت».
- سهمیه و هزینهٔ providerها در `provider_usage` ثبت می‌شود. نرخ‌ها اختیاری‌اند (`*_USD_PER_*`)، و سیستم قیمت ساختگی فرض نمی‌کند.

---

## ۴. ساختار کدها

```
hasabyar/
├── PROJECT_MASTER_DOCUMENTATION.md   ← همین سند
├── CLAUDE.md                ← قاعدهٔ کار برای همهٔ عامل‌ها (AGENTS.md به آن ارجاع می‌دهد)
├── README.md                ← معرفی، اجرا، متغیرهای Railway
├── SECURITY.md
├── package.json, vite.config.js, tailwind.config.js, postcss.config.js, index.html
├── .env.example             ← فهرست متغیرها (بی‌مقدار واقعی)
├── .github/                 ← CI، امنیت، smoke، dependabot، CODEOWNERS، قالب PR
├── server/                  ← Express و منطق سمت سرور
│   ├── index.js             ← نقطهٔ ورود: middleware، حفاظ‌ها، اتصال routeها، سرو dist
│   ├── routes/              ← تعریف مسیرهای API (۱۶ فایل)
│   ├── db/                  ← دسترسی دیتابیس، هر حوزه یک فایل؛ core.js (اتصال، دفترها)، schema.js
│   │   └── transactions/    ← preview، recording، editing، sentenceChecks، duplicates، daySummary
│   ├── accounting/          ← هستهٔ دفتر کل: journalCore، journalBook، reports، yearClose، cheques، vat، depreciation، inventoryClose، payrollJournal، periods
│   ├── chartOfAccounts/     ← کدینگ، الگوی پیش‌فرض، نگاشت، ابعاد (تفصیلی و مرکز هزینه)
│   ├── financialEvents/     ← قرارداد رویداد، زمان‌بندی شناسایی، شادو
│   ├── parsian*.js          ← پل پارسیان (بخش ۴-۲)
│   ├── eventUnderstandingAi.js, understandingResolve.js     ← فهم با AI
│   ├── accountingReviewAi.js, review*.js                    ← صف حسابدار و «تحلیل کن»
│   ├── voice.js, openai.js, openaiRealtime.js, gemini.js    ← صدا
│   ├── backup.js, security.js, access.js, roleResolver.js   ← پشتیبان، امنیت، دسترسی
│   └── financialDna.js, historyLearning.js, topicPromotion.js, firm.js, payroll.js, …
├── shared/                  ← منطق خالص مشترک مرورگر و سرور (۷۹ فایل)
│   ├── parser.js            ← پارسر قطعی (بزرگ‌ترین و حساس‌ترین فایل)
│   ├── normalize.js, persianDate.js, quickDate.js, amountUnit.js
│   ├── eventUnderstanding.js, understandingPlan.js, aiFactContract.js
│   ├── transactionEvent.js, financialEvent.js, accountingDecision.js, accountingRules.js, guards.js, confidenceEngine.js
│   └── *Speech.js           ← شناسایی خانواده‌های گفتار: چک، تحویل، تسویه، ارزش افزوده، دوره، تنخواه، بانک، …
├── src/                     ← React
│   ├── App.jsx              ← پوسته، routeIntent، مدیریت برگه‌ها
│   ├── app/                 ← ناوبری، منو، hookهای ضبط صدا و آفلاین
│   ├── features/<حوزه>/      ← صفحه‌ها: today، capture، understanding، review، ledger، accounting، chart، reports، collaboration، firm، dna، …
│   ├── components/          ← مشترک: LongList.jsx (هر فهرست بلند)، QuickDateInput، DecisionQuestionCard، …
│   └── lib/                 ← api.js (کلاینت API)، realtimeSpeech، liveSpeech، voiceArbitration، wavRecorder، offline*
├── test/                    ← ۲۶۶ فایل node:test؛ helpers/ (voicePipeline.js → runVoice)، fixtures/
├── scripts/                 ← ابزار: production-smoke، verify-parsian-*، scenario-run، understanding-eval، live-100-ai-off، …
├── ops/parsian-pilot-kit/   ← اسکریپت‌های PowerShell برای بررسی بکاپ و restore در sandbox پارسیان (اجرا روی ویندوز مشتری)
├── public/                  ← sw.js، manifest، آیکون‌ها، قالب CSV بانک
├── docs/                    ← سندها (بخش ۱۵)
├── graphify-out/            ← گراف دانش کد (graphify)؛ commit می‌شود
├── .claude/skills/          ← مهارت‌های نصب‌شدهٔ Claude Code (طراحی رابط و غیره)
│
│  —— بیرون از git (در .gitignore) ——
├── data/                    ← دیتابیس محلی، data/workspaces، data/live-tests (نتایج آزمون زنده با نام واقعی)
├── parsian/                 ← بکاپ‌های واقعی مشتری (.bak) و فایل‌های MDB نمونه؛ هرگز commit نمی‌شود
├── _local/                  ← فایل شخصی این ماشین (اسکریپت با کلید، تصویر میز کار)
├── .tmpwork/                ← اسکریپت‌های موقت
└── dist/, node_modules/
```

### ۴-۱. فایل‌های کلیدی و رابطه‌شان

| فایل | وظیفه | به چه وصل است |
|---|---|---|
| `shared/parser.js` | استخراج قطعی مبلغ، جهت، دسته، تاریخ و طرف | مرورگر (متن)، `server/voice.js`، `understandingPlan` (مبلغ) |
| `shared/voiceIntent.js` | تشخیص نیت گفته | `App.jsx` |
| `src/App.jsx` → `routeIntent` | انتخاب مسیر هر گفته | برگه‌های `features/capture` و `features/understanding` |
| `server/db/transactions/recording.js` | ثبت ردیف‌ها و بررسی جمله | `routeTransactionThroughEvents` |
| `shared/accountingDecision.js` | `decide`: ماهیت و نقشهٔ سند | `guards.js`، `accountingRules.js` |
| `server/accounting/journalCore.js` | نوشتن سند متوازن و قفل دوره | همهٔ مسیرهای ثبت |
| `server/eventUnderstandingAi.js` | فراخوانی مدل، کش `understanding_extractions` | `shared/eventUnderstanding.js` |
| `shared/understandingPlan.js` | از فهم مدل، اجزا و پرسش‌ها | `server/understandingResolve.js` |
| `server/accountingReviewAi.js` | «تحلیل کن»؛ قاعدهٔ محلی پیش از مدل | `shared/reviewRuleProposals.js`، `reviewNature.js`، DNA |
| `server/db/core.js` | اتصال SQLite، جداسازی دفترها | همهٔ `server/db/*` |

برای رابطه‌های دقیق از graphify استفاده کن (بخش ۶).

### ۴-۲. پل پارسیان

| فایل | کار |
|---|---|
| `server/parsianBackup.js` | خواندن بایت‌به‌بایت بکاپ SQL Server 2000: صفحه، torn bits، PFS، آرایهٔ slot و syscolumns |
| `server/parsianImport.js` | پیش‌نمایش و ورود کدینگ، تفصیلی و سندها؛ انتخاب واحد مبلغ و نوع کل‌های مبهم |
| `server/parsianPhaseB.js` | فاز ب: بانک، صندوق و تنخواه، اشخاص، نقش‌ها |
| `server/parsianCheques.js` | چک‌ها و تاریخچه (`tbl_RecycleCheck`) |
| `server/parsianStock.js` | موجودی از گردش فاکتورها (میانگین موزون) |
| `server/parsianExtras.js`، `server/parsianSideRecords.js` | فاکتورهای بایگانی، کارت تماس، فرمول تولید، چک ضمانت، سابقهٔ مؤدیان |
| `server/parsianAccessFile.js` | ساخت و خواندن فایل «انتقال اسناد» (Access/Jet 4) با **روش الگو** |
| `server/accountingTransfer.js`، `server/transferTemplates.js` | بستهٔ انتقال، نگاشت کد، SHA-256، سابقهٔ تأیید |

---

## ۵. تغییرات و سوابق توسعه

### ۵-۱. خط زمانی

| ماه | commit | مهم‌ترین‌ها |
|---|---|---|
| اوت ۲۰۲۶ (مرداد و شهریور ۱۴۰۵) | ۸۰ | MVP دفتر صوتی؛ دفتر کل دوطرفه، فاکتور، تطبیق بانک، انبار، مالیات، پشتیبان رمزگذاری‌شده، چند دفتر و نقش (شاخه‌های `codex/*`)؛ تغییر جهت به دفتر حسابداری (۲۷ اوت)؛ فازهای ۱، ۲، ۳ و ۵؛ فایل انتقال پارسیان |
| سپتامبر (شهریور و مهر) | ۲۲۴ | بازبینی زنجیرهٔ صدا (رفع «غلط‌های بی‌صدا»)؛ موتور تصمیم: فاز ۰ ستون فقرات، فاز ۱ نگهبان‌ها، فاز ۲ زمان و دوره (`docs/decision-engine/`)؛ آزمون ۴۰ سناریو |
| اکتبر (مهر و آبان) | ۴۴۸ | صف حسابدار و «تحلیل کن»؛ فهم رویداد با AI (PR #109)؛ موتور ۵ (پیش‌پرداخت دوره‌دار، درآمد انتقالی، PR #132)؛ کارت حساب، تنخواه، دستهٔ هزینه از موضوع، بازطراحی رابط (سبزآبی، حالت تاریک)، یادگیری از AI، شکستن ۸ فایل بزرگ در ۶ فاز، ورود کامل بکاپ پارسیان، DNA مالی |
| نوامبر (آبان) | ۶۰ | گزارش‌های حسابداری، بستن سال، سال مالی دلخواه، چک کامل، موجودی و تولید از بکاپ، پرسنل و حقوق، پیامک بانک، کدینگ سه‌رقمی، گزارش مشکل، اصلاح خانوادگی ۱۰۰ گفتهٔ واقعی، فهرست‌های بلند، دسته‌بندی کالا |

شرح روزبه‌روز با commitها در [`docs/project-progress.md`](docs/project-progress.md) است. بخش‌ها از جدید به قدیم‌اند.

### ۵-۲. commitهای مرجع (نمونهٔ تصمیم‌ساز)

| commit | چه چیزی |
|---|---|
| `f1ac588` | اولین commit (۲۱ اوت ۲۰۲۶) |
| `44487e8` | بازنویسی درست خوانندهٔ بکاپ پارسیان، پس از پارسر غلط `cce95cb` |
| `1ada4ce` | پارسر از AI یاد می‌گیرد، با مرزهای سخت |
| `e906bc3` | آزمون سرعت پارسر مستقل از بار دستگاه |
| `d6840ce`، `bd11cf4` | بستن سال؛ سال مالی دلخواه |
| `3422f52`، `3321328` | چک کامل؛ موجودی از بکاپ |
| `541f7c8` | جداکردن «اعتبار تمام شد» از «محدودیت موقت» |
| `a8a551b` … `435ed06` | ۹ ریشهٔ آزمون زندهٔ ۱۰۰ تراکنش |
| `e782340`، `5afcb67`، `b710d16` | خانواده‌های چک، حقوق، پیامک و تنخواه |
| `1e1b9eb`، `3b4556d` | «نقد یا نسیه؟» و برگشت جنس به حسابدار |
| `b9d1be8`، `559e931`، `de61abe` | فهرست‌های بلند؛ دسته‌بندی کالا |
| `a7c1c4e` | آخرین commit کد پیش از این سند (روی سایت) |

### ۵-۳. شاخه‌ها و نویسنده‌ها

| خانوادهٔ شاخه | منشأ | وضعیت |
|---|---|---|
| `main` | شاخهٔ اصلی و تنها شاخهٔ دیپلوی | فعال |
| `codex/*` (حدود ۷۰ شاخه روی origin) | OpenAI Codex، دورهٔ اوت تا اکتبر | همه merge شده؛ برای سابقه مانده‌اند |
| `claude/*`، `ccr-*` | Claude Code روی وب (PRهای #92 تا #140) | merge شده |
| `feature/ai-event-understanding` | PR #109 | merge شده |
| `dependabot/*` | به‌روزرسانی وابستگی‌ها | merge با PR |
| `backup/stash-*` | stashهای قدیمی محلی، فقط برای نگهداری (۱۱ نوامبر) | **merge نکن**؛ بیشترش در `main` به شکل دیگری آمده |

**نویسنده‌ها (`git shortlog`):**

| نویسنده | commit | توضیح |
|---|---|---|
| `amirtorabysale-prog` | ۶۰۴ | مالک؛ بیشتر commitهای Claude Code محلی با همین نام است |
| `Claude` | ۱۸۳ | |
| `Z User` | ۱۵ | z.ai |
| `dependabot` | ۱۰ | |

از اکتبر، روش کار **commit و push مستقیم روی `main`** است. PR فقط وقتی ساخته شد که کار روی شاخه بود.

### ۵-۴. تصمیم‌های فنی مهم و دلیلشان

| تصمیم | دلیل |
|---|---|
| SQLite یک‌فایل برای هر دفتر | جداسازی کامل دادهٔ مشتریان، و پشتیبان و بازیابی ساده. محدودیت مقیاس در فاز ۷ حل می‌شود |
| `node:sqlite` بی ORM | وابستگی صفر و کنترل کامل SQL |
| پارسر قطعی پیش از AI | آزمون‌پذیر، رایگان و بی‌تأخیر؛ مبلغ هرگز از مدل نمی‌آید |
| کش استخراج مدل (`understanding_extractions`) | آزمون دوبارهٔ همان جمله بی‌هزینه است. کلید کش: نسخهٔ قرارداد + اثر انگشت قرارداد + مدل + متن نرمال‌شده + پاسخ‌ها |
| خواندن بکاپ پارسیان بی restore | مشتری و ما SQL Server نداریم؛ بکاپ فقط خوانده می‌شود |
| فایل انتقال پارسیان با «روش الگو» | قالب Access را جعل نمی‌کنیم. الگو از خروجی خود پارسیان مشتری می‌آید و فقط `tbl_Document` بازنویسی می‌شود |
| نقش به‌جای کد حساب در قاعده‌ها | هر دفتر کدینگ متفاوت دارد |
| شکستن فایل‌های بزرگ (۳۰ مهر) | فایل‌های چندهزارخطی `db.js`، `App.jsx` و … مانع کار موازی عامل‌ها بودند |

---

## ۶. ابزارها و سرویس‌ها

### ۶-۱. در اجرای محصول

| سرویس | نقش | یادداشت |
|---|---|---|
| **Railway** | میزبانی | پروژه `humorous-nature`، سرویس `hasab-yar`، محیط `production`، Volume `hasab-yar-volume`؛ دیپلوی خودکار از `main` |
| **OpenAI API** | صدا، فهم، بررسی، OCR | سازمان «Personal»؛ اعتبار در ۱۳ آبان تمام شد (‎-$0.32)؛ **شارژ دوباره سنجیده نشد** |
| **Google Gemini API** | پشتیبان | کلید روی Railway |
| **GitHub** | مخزن و CI | `amirtorabysale-prog/hasab-yar` |

### ۶-۲. در توسعه

| ابزار | کاربرد |
|---|---|
| **Claude Code** (CLI روی ویندوز کاربر + نسخهٔ وب) | توسعهٔ اصلی از سپتامبر. حافظهٔ جلسه‌ها در `~/.claude/projects/C--Users-User-Desktop-hasabyar/memory/` روی ماشین کاربر است، نه در مخزن. چیزهای لازمِ آن در همین سند آمده |
| **Claude in Chrome** | آزمون زنده روی سایت، ساخت PR (چون `gh` نصب نیست)، بررسی Railway و OpenAI Billing |
| **OpenAI Codex** | دورهٔ اول (شاخه‌های `codex/*`) |
| **z.ai** | چند commit مستقیم روی `main` (اکتبر). کیفیت پایین‌تری داشت (بخش ۹) |
| **graphify** (`pip install graphifyy`) | گراف دانش کد در `graphify-out/`. دستورها: `graphify query "<پرسش>"`، `graphify path "A" "B"`، `graphify explain "<مفهوم>"`. پس از تغییر کد: `graphify update .` و commit خروجی |
| **ChatGPT / Gemini (وب)** | تولید سند و پیشنهاد نام. نمونه‌ها در `docs/research/` و `docs/brand/naming/` |
| **مهارت‌های Claude Code** | `.claude/skills/` در مخزن: طراحی رابط، انیمیشن، دسترس‌پذیری. کاربر خواسته در هر کار مهارت مرتبط بار شود |

### ۶-۳. CI در GitHub Actions

| workflow | کار |
|---|---|
| `.github/workflows/ci.yml` | روی هر PR و push به `main`: `npm ci` → `npm test` → `npm run build` (Ubuntu، Node 22) |
| `.github/workflows/security.yml` | gitleaks (جست‌وجوی راز) و audit وابستگی‌های production. High و Critical رد می‌شوند |
| `.github/workflows/production-smoke.yml` | دستی: تطبیق SHA سایت با SHA مورد انتظار، health و JS فعال (`npm run smoke:production`) |

Dependabot برای npm و actions فعال است. actions با hash پین شده‌اند. CODEOWNERS و قالب PR هم هست؛ قالب PR چک‌لیست اجباری دارد.

---

## ۷. اجرا و توسعه از صفر

### ۷-۱. پیش‌نیاز

- Node.js **۲۲٫۵ یا بالاتر**. پایین‌تر از آن `node:sqlite` نیست.
- Git.
- برای بخش AI، کلید OpenAI یا Gemini. بی‌کلید، پارسر قطعی، ثبت دستی و تایپ زندهٔ Chrome کار می‌کنند.
- **روی ویندوز:** Git Bash یا PowerShell هر دو کار می‌کنند. اسکریپت‌های `ops/` PowerShell‌اند.

### ۷-۲. راه‌اندازی

```bash
git clone https://github.com/amirtorabysale-prog/hasab-yar.git
cd hasab-yar
npm install
cp .env.example .env
# در .env دست‌کم ADMIN_USERNAME و ADMIN_PASSWORD را بگذار:
# رمز دست‌کم ۱۴ نویسه، با حرف و عدد. مالک اول فقط از همین متغیرها ساخته می‌شود؛ ثبت‌نام عمومی نداریم.
npm run dev        # Vite روی http://localhost:5173 و API روی http://localhost:4173
```

| دستور | کار |
|---|---|
| `npm run dev` | توسعه (Vite + `node --watch server/index.js`) |
| `npm run build` | ساخت `dist/` |
| `npm start` | اجرای production (سرو `dist/` + API) |
| `npm test` | همهٔ آزمون‌ها (`node --test`، چند دقیقه) |
| `node --test test/<file>.test.js` | یک آزمون |
| `npm run seed` | دادهٔ نمایشی (یا `SEED_DEMO=true`) |
| `npm run smoke:production` | کنترل سایت (`PRODUCTION_URL`، `EXPECTED_SHA`) |
| `npm run verify:parsian` | رفت‌وبرگشت پارسیان |
| `node scripts/verify-parsian-bak.mjs <file.bak>` | سنجش خوانندهٔ بکاپ |

### ۷-۳. آزمون یک جمله بی‌دیتابیس

```js
// test/helpers/voicePipeline.js
import { runVoice } from './helpers/voicePipeline.js';
const result = runVoice('۲۰ میلیون ودیعه دفتر را پرداخت کردم');
// result: همان چیزی که مسیر برنامه از این جمله می‌سازد (نوع، مبلغ، مسیر)
```

### ۷-۴. سبک آزمون

- آزمون باید **رفتار** را بسنجد، نه متن کد را با regex. آزمون‌های regex z.ai نقص‌ها را نگرفتند.
- **آزمون خانوادگی:** هر عضو خانوادهٔ رویداد دست‌کم یک جمله دارد، به‌علاوهٔ نمونه‌های منفی.
  جملهٔ واقعی کاربر عیناً در آزمون می‌ماند (نمونه: `test/cash-or-credit-family.test.js`، `test/live-100-family.test.js`).
- **دادهٔ آزمون ساختگی است:** مثلاً `شرکت نمونه آلفا` و کد `999999999999`. نام واقعی مشتری هرگز در آزمون نمی‌آید.
- **AI در آزمون:** خروجی واقعی مدل که از سایت برداشته شده، fixture است. نمونه: `test/fixtures/scenarios-100-ai-model-outputs.json`.
- **بکاپ ساختگی پارسیان:** `test/helpers/parsianBakFixture.js` بکاپ سینتتیک با ساختار واقعی SQL Server 2000 می‌سازد.

### ۷-۵. آزمون با AI واقعی

کلیدها فقط روی Railway‌اند و نسخهٔ محلی کلید ندارد. پس آزمون AI روی سایت اجرا می‌شود (بخش ۸-۴).

---

## ۸. استقرار و انتشار

### ۸-۱. وضعیت

| مورد | مقدار |
|---|---|
| نشانی | `https://hasab-yar-production.up.railway.app` |
| صفحهٔ عمومی | ندارد؛ همه‌چیز پشت ورود است، جز `/api/health` |
| دامنهٔ اختصاصی | ندارد |
| نسخهٔ فعلی | `a7c1c4e` (سنجیده با `/api/health` در ۱۱ نوامبر) |
| داده | SQLite روی Volume `hasab-yar-volume` |
| ساخت | تشخیص خودکار Railway: `npm install` → `npm run build` → `npm start`. فایل `railway.json`، `Dockerfile` یا `Procfile` در مخزن نیست |

**مقدار دقیق `DATABASE_PATH` روی Railway سنجیده نشد.** README مقدار `/data/hesab-yar.sqlite` را توصیه می‌کند.

### ۸-۲. فرایند انتشار

1. کار روی `main` (یا شاخه + PR) commit می‌شود. پیش از آن `npm test` و `npm run build` باید سبز باشند.
2. `git push origin main`. CI اجرا می‌شود و Railway خودکار دیپلوی می‌کند. CI و دیپلوی با هم ۱۰ تا ۲۵ دقیقه طول می‌کشند.
3. **سنجش:** `curl -s https://hasab-yar-production.up.railway.app/api/health`. مقدار `release.sha` باید با `git rev-parse origin/main` یکی باشد.
4. اگر کاربر بخشی را نمی‌بیند، اول نسخهٔ دیپلوی‌شده و هدر کش را بسنج، بعد سراغ کد برو.

### ۸-۳. وقتی دیپلوی گیر می‌کند (دو بار رخ داد)

- **مورد ۱:** Railway پیام pushهای زمان قطعی‌اش را نگرفت و سایت روی commit قدیمی ماند.
- **مورد ۲:** دیپلوی‌ها حدود یک ساعت `in_progress` ماندند.

**راه:**

1. `release.sha` را با `origin/main` مقایسه کن.
2. اگر CI سبز است و sha عقب است، `git commit --allow-empty -m "Trigger deploy"` و push کن.
3. اگر پس از ۱۵ دقیقه هنوز گیر است، یک commit خالی دیگر بفرست.
4. آخرین چاره: کاربر در Railway دکمهٔ Deploy را بزند یا Settings → Source را بررسی کند.

**مهم:** فهرست deployments گیت‌هاب معیار نیست. معیار `/api/health` است.

### ۸-۴. آزمون روی سایت

برای آزمون روی سایت:

- **مرورگر:** آزمون از تب Chrome کاربر (Claude in Chrome) و با `fetch` اجرا می‌شود.
- **CSRF:** مقدارش از `GET /api/auth/status` می‌آید. اگر ۴۰۳ گرفتی، آن را تازه کن.
- **هدر دفتر:** هر درخواست هدر `x-workspace-id` دفتر آزمایشی را لازم دارد.

**فهم رویداد بی‌هزینه:**

- `POST /api/understanding/cases` را با `clientId` تازه بفرست. جملهٔ تکراری از کش مدل می‌آید و سهمیه مصرف نمی‌کند.
- خروجی خام مدل در `modelOutput` از `GET /api/understanding/cases` است.
- پاسخ را با `POST …/cases/:id/answers` و بدنهٔ `{answers:{<qid>:{valueId}}}` بفرست. بی پوشش `answers`، پاسخ بی‌صدا نادیده گرفته می‌شود.
- پیش‌نمایش در `components[].preview.lines` است. پس از بررسی، پرونده را `dismiss` کن تا هیچ سندی ثبت نشود.

**«تحلیل کن»:**

- کش ندارد و هر بار مدل را صدا می‌زند. هر درخواست حدود ۳۸ هزار توکن ورودی است، چون کل کدینگ و اشخاص دفتر فرستاده می‌شود.
- اول `proposal.model` را ببین. اگر `nature-rules-v1` است، مدل اصلاً صدا زده نشده و ریشه در قاعده‌های محلی است.

**محدودیت ابزار Chrome:**

- `javascript_tool` حدود ۴۵ ثانیه timeout دارد و خروجی را حدود ۱۰۰۰ نویسه می‌بُرد.
- حلقهٔ بلند را به‌صورت promise روی `window` بساز، نتیجه را در `localStorage` یا یک `<pre>` بنویس و با `get_page_text` بخوان.

**در میانهٔ اجرای آزمون push نکن.** دیپلوی سرور را ری‌استارت می‌کند و نسخه‌ها قاطی می‌شوند.

### ۸-۵. دسترسی از ایران

- HTTPS لبهٔ Railway روی برخی اپراتورها (همراه اول) فیلتر است: TLS برقرار می‌شود ولی پاسخی نمی‌آید.
- `curl` از ترمینال گاهی `Connection reset` می‌گیرد، در حالی که سایت سالم است. پیش از نتیجه‌گیری از Chrome با فیلترشکن بسنج.
- راه پیشنهادی (**ایده، اجرا نشده**): دامنهٔ اختصاصی پشت Cloudflare با proxy روشن.

### ۸-۶. بازگشت (rollback)

- کد: `git revert <sha>` و push. از force-push روی `main` پرهیز کن.
- داده: پشتیبان رمزگذاری‌شده (`docs/backup-and-recovery.md`). هر بازیابی پیش از اجرا یک `pre-restore` می‌سازد.

---

## ۹. مشکلات و چالش‌ها

### ۹-۱. حل‌شده

| مشکل | علت | راه‌حل |
|---|---|---|
| «هفصد هزار تومن» = ۱۰۰۰ تومان بی هشدار | واژه‌های محاوره‌ای عدد در واژگان نبود و مقیاس تنها `×1` گرفت | واژگان کامل شد، و **مقیاس بی‌عدد پرچم می‌خورد**. قاعده: هر حدس پارسر پرچم بخورد (`docs/voice-entry.md`) |
| «دیروز» نادیده، عدد چسبیده («دوهزار»)، «کد حساب هزار و دویست» مبلغ شمرده می‌شد | پارسر | اصلاح؛ تاریخ، تعداد، درصد و کد هرگز مبلغ نیستند |
| قابلیت تازه بعد از دیپلوی دیده نمی‌شد | `index.html` یک ساعت در کش مرورگر می‌ماند | `no-cache` روی `index.html` و `sw.js`، `immutable` روی assetها؛ قفل در `test/static-cache-headers.test.js` |
| ۶۸ سند «نامتوازن» جعلی از بکاپ و فقط ۳۱٪ مبلغ‌ها | پارسر z.ai (`cce95cb`) torn bits، PFS و slot array را نمی‌خواند | بازنویسی در `44487e8`؛ عددهای مرجع در بخش ۱۳ |
| موتور ارتقای برچسب z.ai چهار نقص دفتر کل داشت | سند معکوس‌شده، دورهٔ قفل، معین بی‌کل، کد با ارقام فارسی | اصلاح (۲۸ مهر) |
| «عیدی» درون «سعیدی» پیشنهاد حقوق ساخت | قاعدهٔ محلی بی مرز واژه | اصلاح؛ درس: اول `proposal.model` را ببین |
| «آینده» (نام بانک) زمان آینده خوانده می‌شد | واژهٔ مبهم | ریشهٔ ۱ (`a8a551b`) |
| «تجارت» در نام شرکت بانک خوانده می‌شد | `bankPartyName` در `shared/banks.js` | `9605480` |
| `bank_id` تهی در ورود پارسیان | ورود | ورود و ترمیم یک‌باره (`a8a551b`) |
| جهت پول برعکس («از/به بانک ما») | قاعدهٔ جهت | `98b0318`، `0368e84` |
| دیپلوی گیر کرده | Railway | commit خالی (بخش ۸-۳) |
| آزمون سرعت پارسر زیر بار دستگاه قرمز می‌شد | زمان مطلق | آزمون نسبی (`e906bc3`). اگر حالا قرمز شود، کندی واقعی است |
| کلید «همه را اول AI بفهمد» سبز بود ولی AI اجرا نمی‌شد | موتور ۲ جدا خاموش بود | `src/lib/aiForAll.js`: حالت «نیمه‌روشن» نشان داده می‌شود و کلید هر دو را روشن می‌کند |
| یک آزمون موجود بی‌صدا رونویسی شد | Write روی فایل موجود | پیش از ساخت فایل تازه، نبودنش را بسنج |

### ۹-۲. باز

| مشکل | وضعیت |
|---|---|
| اعتبار OpenAI تمام شده (۱۳ آبان) | **شارژ دوباره سنجیده نشد.** بی‌آن، «تحلیل کن» و OCR روی سایت خطای ۴۲۹ می‌دهند. فهم رویداد فقط برای جملهٔ کش‌شده کار می‌کند |
| «تحلیل کن» گران است (حدود ۳۸ هزار توکن) | کوچک‌کردن دستور فقط با اجازهٔ کاربر |
| کیفیت تشخیص گفتار روی صدای واقعی کاربر | هرگز با میکروفن واقعی کالیبره نشد |
| `ScriptProcessorNode` روی thread اصلی | باید `AudioWorklet` شود. عمداً انجام نشد، چون بی میکروفن قابل تأیید نبود |
| گفتهٔ «خریدیم»ِ بی فعل پول | همچنان می‌پرسد |
| تحویل جنس در برابر پیش‌پرداخت («بابت») | عمداً بیرون از مسیر است |
| مخاطب تکراری ساختهٔ ثبت غلط ۱۲ آبان در دفتر آزمایشی | حالا پرسیده می‌شود، ولی خودش پاک نشده |
| جدول‌های خوانده‌نشدهٔ پارسیان | سطل بازیافت، `Tick`، `Remain`، `FirstRemain`، `tbl_Kamali`، `tbl_NEWMovadian` (معنا نامعلوم) |
| نام‌های واقعی مشتری در تاریخچهٔ git و در `docs/project-progress.md` | پاک‌کردن تاریخچه فقط با تصمیم کاربر |

---

## ۱۰. تصمیم‌ها و محدودیت‌ها

### ۱۰-۱. قاعده‌هایی که بی‌هماهنگی تغییر نمی‌کنند

1. **هیچ مبلغی بی کارت تأیید صریح کاربر ثبت نمی‌شود.**
   - مدل زبانی مبلغ نمی‌نویسد.
   - تعداد، درصد، روز، ساعت و شمارهٔ فاکتور، رسید، سفارش یا تلفن هرگز مبلغ نیستند.
2. **فاز ۰ (کیفیت صدا) دروازهٔ هر merge است.**
   - این آزمون‌ها باید سبز بمانند: `voice-corpus`، `voice-arbitration`، `voice-decision`، `voice-fixtures`، `realtime-speech`، `live-speech`، `wav-recorder` و `parser`.
   - این فایل‌ها برای راحتی تضعیف نمی‌شوند: `src/lib/realtimeSpeech.js`، `liveSpeech.js`، `voiceArbitration.js` و `shared/parser.js`.
3. **تایپ زندهٔ Chrome و ثبت دستی هرگز قطع نمی‌شوند**: نه با پایان سهمیه، نه با خطای provider، نه آفلاین.
4. **یادگیری از AI** (`server/db/aiLessons.js`) فقط **دسته** را یاد می‌گیرد. شرط‌ها:
   - جهت پول یکی باشد؛
   - موضوع در خود جمله باشد؛
   - درس روی همان جمله امتحان شده باشد؛
   - پیش‌فرض‌شدن پس از ۲ تأیید باشد.
   - اختلاف ساختاری هرگز خودکار نیست: جهت، پول نرفته، جیب شریک، انتقال، تسویه و مبلغ.
   - آزمون `test/ai-lessons.test.js` این مرزها را قفل می‌کند.
5. **فایل انتقال پارسیان:**
   - کدها باید از قبل در مقصد باشند، چون فایل کدینگ حمل نمی‌کند.
   - تاریخ دقیقاً `YYYY/MM/DD` و داخل سال مالی باز باشد. `1405/6/5` ممنوع است.
   - سند نامتوازن و ورود تکراری سمت حساب‌یار جلوگیری می‌شود، چون پارسیان هر دو را می‌پذیرد.
   - شمارهٔ سند حساب‌یار در شرح می‌رود.
   - سقف هر فایل ۴۰۱ ردیف است.
   - `directImportCertified` سراسری `true` نمی‌شود. تأیید ورود برای هر نصب جداست.
6. **واحد مبلغ پارسیان از بکاپ درنمی‌آید.** schema پارسیان ستون ریال/تومان ندارد، پس واحد همیشه از دفتر پرسیده می‌شود.
7. **بکاپ مشتری فقط خوانده می‌شود.** نه restore، نه نوشتن در آن.
8. **راز:** جدول‌های `tbl_NEWMovadianInfo` (کلید خصوصی سامانهٔ مؤدیان) و `tbl_User` (رمز کاربران) پارسیان هرگز خوانده نمی‌شوند.
   آزمون «راز خوانده نمی‌شود» در `test/parsian-full-import.test.js` است.
9. **فاز تازه بی معیار پذیرش فاز قبل شروع نمی‌شود.** سامانهٔ مؤدیان پیش از فازهای ۱ تا ۵ و بی شریک حقوقی شروع نمی‌شود.
10. **گزارش‌ها عمداً صفحه‌بندی ندارند**، چون چاپ و خروجی کامل لازم است.
    هر فهرست بلند دیگر از `src/components/LongList.jsx` استفاده می‌کند (جست‌وجو با ي/ی، رقم فارسی/لاتین، چیپ فیلتر و «نمایش بیشتر»).
11. **ارزش موجودی** با میانگین موزون محاسبه می‌شود. این پیش‌فرض گذاشته شد و کاربر صریح تأیید نکرده است.
    در تولید، دستمزد و سربار جذب نمی‌شود، چون عدد حدسی نمی‌سازیم.

### ۱۰-۲. تصمیم‌های محصولی کاربر (مصوب)

| تصمیم | معنا |
|---|---|
| «با N درصد» | مبلغ پایه است و مالیات رویش افزوده می‌شود |
| A014 | خرید یا فروشی که از پول هیچ نگفته، «نقد یا نسیه؟» می‌پرسد. «نسیه» یعنی معاملهٔ انجام‌شده |
| A081/A082 | برگشت از خرید و فروش به حسابدار می‌رود، بی پیشنهاد |
| اجارهٔ همین ماه | گزینهٔ «فقط همین یک ماه» یعنی هزینهٔ دوره، نه پیش‌پرداخت |
| رابط | رنگ سبزآبی، حالت تاریک با کلید، انتشار بخش‌به‌بخش |
| نام برند «رقوم» | رد شد چون تلفظش سخت است. آسانی گفتن، شرط اول نام تازه است (`docs/brand/naming/`) |

### ۱۰-۳. قابلیت‌های عمداً خاموش یا محدود

| قابلیت | وضعیت |
|---|---|
| پنل پایلوت، پلن و بودجهٔ دلاری، متریک provider | فقط مدیر سیستم (`isSystemAdmin`) |
| پروفایل «حساب شخصی»، پرسش‌وپاسخ فارسی از داده، ریل نبض نقدینگی | بیرون از مسیر اصلی (`docs/firm-roadmap.md`، جدول آخر) |
| فهم با AI برای همه | با سیاست هر دفتر روشن می‌شود (`mode`، `scope`، `engineV2`)؛ پیش‌فرض خاموش |
| برگشت کالا و پرداخت نقدی چندسطری (قسط = اصل + سود) از «تحلیل کن» | پشتیبانی نمی‌شود؛ رابط صریح می‌گوید |
| Gemini | قرار بود پس از تثبیت مسیر اصلی حذف شود. **هنوز هست** |

---

## ۱۱. امنیت و اطلاعات حساس

**در این سند هیچ رمز یا کلیدی نیست.** فقط نام و محل آن‌ها آمده است.

### ۱۱-۱. متغیرهای محیطی

نمونهٔ بی‌مقدار در `.env.example` است.

| متغیر | کاربرد | الزام |
|---|---|---|
| `ADMIN_USERNAME`، `ADMIN_PASSWORD` | ساخت مالک اول | رمز دست‌کم ۱۴ نویسه، با حرف و عدد |
| `CSRF_SECRET`، `AUTH_FINGERPRINT_SECRET` | امضای CSRF و اثر انگشت نشست | در production دست‌کم ۳۲ نویسهٔ تصادفی و مستقل؛ با مقدار نمونه، سرویس عمداً بالا نمی‌آید |
| `TRUST_PROXY_HOPS` | تعداد proxy تا Railway | عدد ۱ تا ۳ |
| `NODE_ENV` | `production` روی Railway | |
| `PORT` | پیش‌فرض 4173 | Railway خودش می‌دهد |
| `DATABASE_PATH` | فایل SQLite کنترل؛ دفترها کنارش در `workspaces/` | روی Volume |
| `BACKUP_DIR`، `BACKUP_ENCRYPTION_KEY`، `BACKUP_RETENTION_DAYS` | پشتیبان خودکار روزانهٔ رمزگذاری‌شده | کلید دست‌کم ۳۲ نویسه |
| `OPENAI_API_KEY`، `GEMINI_API_KEY` | AI | فقط سمت سرور؛ هرگز به مرورگر یا build نمی‌رود |
| `OPENAI_*_MODEL`، `GEMINI_*_MODEL`، `RECEIPT_OCR_MODEL`، `VOICE_PROVIDER_ORDER`، `OPENAI_REALTIME_TRANSCRIBE_DELAY` | انتخاب مدل | اختیاری |
| `OPENAI_TRANSCRIBE_USD_PER_MINUTE` و نرخ‌های مشابه | محاسبهٔ هزینه | اختیاری |
| `DEFAULT_WORKSPACE_PLAN`، `SEED_DEMO` | پلن پیش‌فرض، دادهٔ نمایشی | |
| `RAILWAY_GIT_COMMIT_SHA` | خود Railway می‌گذارد؛ برای `/api/health` و تشخیص نسخهٔ تازه برای کپی پیش از migration | |
| `RATE_LIMIT_*`، `AI_LIMIT_*` | سقف درخواست هر شبکه و هر کاربر، و سقف فراخوانی AI | اختیاری؛ پیش‌فرض‌ها در `docs/security-hardening.md` |
| `MIGRATION_SNAPSHOTS` | `off` کپی پیش از migration را خاموش می‌کند | اختیاری |
| `HY_USER`، `HY_PASS`، `HY_LEDGER`، `BASE_URL` | فقط اسکریپت‌های آزمون در `scripts/` | محلی |

**متغیرهای Railway** طبق تصویر صفحهٔ Variables در ۷ اکتبر ۲۰۲۶:

```
ADMIN_PASSWORD, ADMIN_USERNAME, AUTH_FINGERPRINT_SECRET, CSRF_SECRET, DATABASE_PATH,
GEMINI_API_KEY, GEMINI_MODEL, NODE_ENV, OPENAI_API_KEY, SEED_DEMO, TRUST_PROXY_HOPS
```

**⚠ `BACKUP_ENCRYPTION_KEY` در آن فهرست نبود.** یعنی ممکن است پشتیبان خودکار سمت سرور روی سایت خاموش باشد.
وضعیت امروز **سنجیده نشد**. راه بررسی: پاسخ `/api/bootstrap` بخش `backup.configured`، یا صفحهٔ Variables در Railway.
اگر خاموش است، تنها نسخهٔ داده همان Volume است. Railway بخش Backups هم دارد؛ فعال بودنش **سنجیده نشد**.

### ۱۱-۲. دسترسی‌ها

| موضوع | سازوکار |
|---|---|
| ورود | رمز با scrypt (N=2^15، ارتقای خودکار رمزهای قدیمی)، نشست HttpOnly با SameSite، سه قفل تلاش ناموفق (شبکه+مرورگر، فقط شبکه، نام کاربری) و کوکی دستگاه شناخته‌شده تا قفل نام کاربری سلاح مهاجم نشود |
| سقف درخواست | بی‌نشست برای هر شبکه، هر کاربر، تغییردهنده‌ها جدا، و سقف AI برای هر کاربر و دفتر (`requestGuards.js`، `aiBudget.js`) |
| ثبت تکراری | `Idempotency-Key` روی هر درخواست تغییردهنده؛ صف آفلاین شناسهٔ قلم را می‌فرستد |
| رویداد و خطا | دفتر رویدادهای امنیتی و صندوق خطای سرور در پایگاه کنترل؛ «تنظیمات › رویدادهای امنیتی» برای مدیر سامانه؛ لاگ JSON بی‌راز (`log.js`) |
| migration | کپی پیش از migration هر نسخهٔ تازه، migrate همهٔ دفترهای فعال پیش از باز شدن پورت، health check در `railway.json`، آزمون ارتقا از schema مهرماه در CI |
| ثبت‌نام | عمومی نیست؛ مالک اول از متغیر محیطی ساخته می‌شود. نام مدیر سامانه فقط از `systemAdminUsername` (`security.js`) خوانده می‌شود |
| ساخت حساب و دفتر (۲۶ آبان ۱۴۰۵) | مالک دفتر برای عضوش حساب می‌سازد؛ آن حساب دفتر تازه نمی‌سازد مگر مدیر سامانه اجازه بدهد، و هر کاربر سقف ساخت دارد (`MAX_CREATED_WORKSPACES_PER_USER`). کاربرِ دفتر دیگر دعوت می‌شود و تا خودش نپذیرد عضو نیست (`workspace_invitations`). شرح: `docs/workspaces-and-roles.md` |
| نقش‌ها | مالک، مدیر، حسابدار، فقط‌مشاهده (`server/access.js`، `docs/workspaces-and-roles.md`). بازیابی پشتیبان فقط با مالک است |
| CSRF | روی همهٔ درخواست‌های تغییر |
| حساب‌های خارجی | GitHub (`amirtorabysale-prog`)، Railway، پنل OpenAI، Google AI Studio. همه در اختیار مالک‌اند و هیچ اعتباری در مخزن نیست |

### ۱۱-۳. دادهٔ مشتری

- بکاپ‌های واقعی پارسیان در `parsian/` (gitignored) و بیرون از مخزن روی دسکتاپ کاربر می‌مانند. هیچ‌کدام commit نمی‌شوند.
  `.gitignore` این الگوها را بیرون نگه می‌دارد: `*.bak`، `*.mdb`، `*.sqlite`، `*.hybackup`، `data/`، `parsian/`، `.env*`.
- نتیجهٔ آزمون زنده با نام‌های واقعی در `data/live-tests/` است و commit نمی‌شود.
- **پیش از هر commit** با `git grep` دنبال نام‌های بکاپ بگرد.
- **وضعیت دسترسی مخزن:**
  - در مهر و آبان ۱۴۰۵ مخزن **عمومی** بود.
  - در ۱۱ نوامبر، API گیت‌هاب بی احراز هویت `404` داد. پس احتمالاً حالا خصوصی است؛ **از تنظیمات GitHub تأیید شود**.
  - تاریخچهٔ git دو نام شرکت طرف‌حساب از آزمون‌های قدیمی z.ai را دارد.
  - `docs/project-progress.md` هم نام دفتر آزمایشی مشتری را دارد.
  - پاک‌کردن هر دو فقط با تصمیم مالک انجام می‌شود.

### ۱۱-۴. هشدار فوری

فایل `_local/ask.py` (قبلاً در ریشهٔ پروژه، هرگز commit نشده) **یک کلید Google API را به‌صورت متن ساده دارد**.

1. آن کلید را در Google AI Studio باطل کن.
2. فایل را پاک کن یا کلید را به متغیر محیطی ببر.

gitleaks در CI جلوی commit چنین چیزی را می‌گیرد، ولی فایل محلی را نمی‌بیند.

---

## ۱۲. برنامهٔ ادامهٔ توسعه

### ۱۲-۱. قدم بعدی

**پیش‌نیاز:** وضعیت اعتبار OpenAI را در Billing ببین. مانده را با «سقف ماهانه» در صفحهٔ Usage اشتباه نگیر.

1. **اگر اعتبار هست:**
   - روی دفتر آزمایشی سایت «تحلیل کن» را روی مواردی اجرا کن که پیش‌تر «نقش حساب در پیشنهاد AI معتبر نیست» می‌دادند (حدود ۱۵ مورد).
   - ریشهٔ ۳ را هم بسنج: «تحلیل کن» تومانی در دفتر ریالی (`9ff93f9`).
   - این دو اصلاح در کد هستند ولی هرگز روی سایت آزموده نشدند.
2. **اگر نیست:** این کار به خرید اعتبار وابسته است و خرید کار مالک است. برو سراغ بند ۲ از ۱۲-۲.

### ۱۲-۲. فهرست اولویت‌دار

| # | کار | وابستگی | پس از آن |
|---|---|---|---|
| ۱ | آزمون سایت «تحلیل کن» (۱۲-۱) | اعتبار OpenAI | اجرای دوبارهٔ ۱۰۰ گفته |
| ۲ | پرسش «نقد یا نسیه؟» در مسیر بی‌AI (کارت تراکنش و جای ثبت) | — | آزمون خانوادگی و دور تازهٔ ۱۰۰ گفته |
| ۳ | داوری‌های باز: A008/A010، A072، A078؛ معکوس سند A083 دور اول | تصمیم مالک | اصلاح خانوادگی |
| ۴ | کوچک‌کردن دستور «تحلیل کن»: فقط حساب‌ها و اشخاص مرتبط، نه کل دفتر | **اجازهٔ مالک** | سنجش کیفیت با همان موارد |
| ۵ | سنجش پشتیبان خودکار روی سایت (`BACKUP_ENCRYPTION_KEY`) و Backups در Railway | دسترسی Railway | آزمون بازیابی طبق `docs/backup-and-recovery.md` |
| ۶ | فاز ۶: ایمپورت اکسل طرف‌حساب و کالا | — | — |
| ۷ | بستن واقعی ۱۴۰۳ روی دفتر آزمایشی، و «تأیید یک‌جا» | تصمیم مالک | — |
| ۸ | پارسیان: اثر ورود دوباره روی دفتر قدیمی؛ سطل بازیافت، `Tick`، `Remain`؛ اعلان سررسید و چاپ چک | ترتیب منتظر مالک | — |
| ۹ | تولید: جذب دستمزد و سربار؛ حذف یا برگشت تولید ثبت‌شده | تصمیم روش | — |
| ۱۰ | فاز ۷: 2FA، فهرست نشست‌ها، گزارش دسترسی، بازیابی نقطه‌ای، تست بار | — | لازمهٔ فروش به دفتر با ده‌ها پرونده |
| ۱۱ | فاز ۱۰: صفحهٔ عمومی محصول (پوزیشن دفتر حسابداری؛ `<meta description>` هنوز شخصی است) + دامنه پشت Cloudflare برای دسترسی از ایران | نام برند (منتظر) | پورتال صاحب کسب‌وکار |
| ۱۲ | فاز ۹: لیست بیمه، مالیات حقوق، FIFO، چندانبار، ارز؛ پل سپیدار و هلو | — | — |
| ۱۳ | فاز ۸: سامانهٔ مؤدیان | شریک حقوقی + مشتری پرداخت‌کننده | — |
| ۱۴ | بدهی فنی: `AudioWorklet`؛ کالیبره‌کردن صدا با ۱۰ تا ۱۵ جملهٔ واقعی کاربر | میکروفن واقعی | — |
| ۱۵ | تمیزکاری داده: نام مشتری از `docs/project-progress.md` و (با تصمیم) از تاریخچهٔ git؛ مخاطب تکراری دفتر آزمایشی | تصمیم مالک | — |

### ۱۲-۳. روش هر کار

1. خانوادهٔ رویداد را بنویس.
2. ریشه را پیدا کن؛ همهٔ مسیرهای هم‌اثر را بگرد.
3. آزمون خانوادگی بنویس، با نمونهٔ منفی.
4. `npm test` و `npm run build` را اجرا کن.
5. commit و push کن، و دیپلوی را با `/api/health` بسنج.
6. **کل ۱۰۰ گفته** را از کش روی سایت دوباره اجرا کن و با دور قبل مقایسه کن. پسرفت یعنی اصلاح تمام نیست.
7. این سند یا `docs/project-progress.md` را به‌روز کن.
8. `graphify update .` را اجرا کن.

---

## ۱۳. نکته‌های مهم برای جانشین

1. **گزارش کاربر نمونه است، نه محدوده.** اصلاح یک جمله، جمله‌های هم‌خانواده را درست نمی‌کند و این بارها ثابت شد.
   شکل‌های گفتن را هم بسنج: محاوره، «اقای» بی‌دقت، فعل چسبیده به نام، ارقام فارسی و لاتین.
2. **«بررسی کن» یعنی فقط گزارش.** بی اجازه کد را تغییر نده.
3. **commitِ push‌نشده برای کاربر یعنی کار انجام‌نشده.** پس از commit، push کن.
   push روی `main` گاهی اجازهٔ صریح می‌خواهد؛ قاعده‌اش در `.claude/settings.local.json` کاربر است.
4. **پیش از شروع، `git fetch` و `git log main..origin/main` را بزن.** عامل‌های دیگر (Codex، z.ai، Claude وب) مستقیم روی `main` push کرده‌اند.
   conflict رایج در فهرست importهای `server/index.js` است.
5. **کار عامل‌های دیگر را بی بررسی نپذیر.** z.ai دو بار نقص جدی دفتر کل وارد کرد و آزمون‌هایش فقط متن کد را می‌خواند.
6. **عددهای مرجع بکاپ پارسیان (db_111403):**
   - ۲۶ کل، ۸۴ معین، ۳۷ تفصیلی؛
   - ۲۴۹۹ ردیف سند؛ سندهای ۱ تا ۱۵۲ پیوسته و همه متوازن؛
   - جمع هر طرف ۲۸۳٬۸۸۴٬۷۵۴٬۴۴۸.

   هر خواننده‌ای که عدد دیگری بدهد، خطا دارد.

   **قواعد خواندن بکاپ:**
   - صفحه‌ها را با `m_pageId` پیدا کن، نه پشت سر هم.
   - torn bits را برگردان: اگر `flagBits & 0x100` بود، دو بیت پایین بایت `512*(k+1)-1` برای k از ۱ تا ۱۵.
   - صفحهٔ تخصیص‌نیافته را با PFS کنار بگذار (بیت 0x40).
   - فقط از آرایهٔ slot بخوان و ghost را رد کن.
   - تاریخ `SanadDate` یک `nvarchar` با قالب `YYYY/MM/DD` است.
   - کد نمایشی برعکس است: `تفصیلی-معین-کل`.
   - کد معین و تفصیلی سراسری نیستند؛ کلیدشان `KolCode+Code` است.
   - `tbl_FactNum` جمع درست ندارد؛ مبلغ از ردیف‌های `tbl_Factor` می‌آید.
7. **نتیجهٔ غلط قاعده شبیه خطای AI است.** پیش از دست‌بردن در پرامپت، `proposal.model` را ببین.
8. **کاربر بخشی را نمی‌بیند؟** اول نسخهٔ دیپلوی‌شده و کش را بسنج، بعد کد.
9. **`curl` به Railway reset شد؟** سایت لزوماً نخوابیده؛ از Chrome بسنج.
10. **در OpenAI Usage، «$X / $100» سقف ماهانه است، نه مانده.** مانده را در Billing overview ببین.
11. **Chrome بی حضور کاربر فریم کند می‌سازد.** timeout اسکرین‌شات یعنی پنجره پنهان است.
    حرکت و انیمیشن را با computed style بسنج.
12. **پیش از Write کردن فایل تازه، نبودنش را بسنج.** یک آزمون موجود این‌طور بی‌صدا رونویسی شد.
13. **پاسخ به کاربر کاملاً فارسی است**، کوتاه و صریح.
    کاربر می‌خواهد مخالفت مستدل را بشنود و از تعریف و تمجید بیزار است.
14. **صدا برای کاربر حیاتی است.** هر کاری که ضبط، تایپ زنده یا تشخیص عدد را کند یا خراب کند، رد می‌شود.
15. **اسکریپت خودکار پاسخ‌دهی در آزمون ۱۰۰ گفته خطا دارد:**
    - در «تسویهٔ کدام» گاهی «هیچ‌کدام» برمی‌دارد؛
    - در انتقال مبدأ و مقصد را اشتباه برمی‌دارد؛
    - پرسش «مقیاس» گزینهٔ `yes` می‌خواهد، نه برچسب «بله».

    این‌ها خطای اسکریپت‌اند نه برنامه. دستی تکرار کن.
16. **نتیجهٔ مورد به مورد هر دور آزمون را نگه دار** (`data/live-tests/`)، وگرنه مقایسهٔ دورها ممکن نیست.
17. **graphify را کامل اجرا کن.** خروجی را به `head` نفرست؛ پیام «graph unchanged» یعنی کار نیمه‌کاره ماند.

---

## ۱۴. راهنمای تحویل پروژه به توسعه‌دهنده یا هوش مصنوعی جدید

### گام ۱ — خواندن (به این ترتیب)

1. همین سند، کامل.
2. [`CLAUDE.md`](CLAUDE.md): قاعدهٔ «خانواده»، برای هر عاملی.
3. [`docs/firm-roadmap.md`](docs/firm-roadmap.md): مسیر محصول و معیار پذیرش هر فاز.
4. سه بخش اول [`docs/project-progress.md`](docs/project-progress.md): کار جاری و ماندهٔ ریز.
5. [`docs/architecture-layers.md`](docs/architecture-layers.md) و [`docs/ai-event-understanding.md`](docs/ai-event-understanding.md).
6. اگر سراغ پارسیان می‌روی: [`docs/excel-and-parsian-bridge.md`](docs/excel-and-parsian-bridge.md).
   اگر سراغ صدا می‌روی: [`docs/voice-entry.md`](docs/voice-entry.md).
7. `graphify-out/GRAPH_REPORT.md` برای نمای کلی کد. سپس `graphify query`.

### گام ۲ — بررسی وضعیت (پیش از هر تغییر)

```bash
git fetch --all --prune
git status && git log --oneline -10 && git log main..origin/main --oneline
npm ci && npm test && npm run build          # باید ۰ شکست باشد
curl -s https://hasab-yar-production.up.railway.app/api/health   # release.sha == origin/main ؟
```

بعد از این دستورها:

- اعتبار OpenAI را در Billing و `backup.configured` را روی سایت ببین (بخش ۱۱-۱).
- فهرست منتظر تصمیم مالک را از بخش ۱۲-۲ با او مرور کن.

### گام ۳ — کارهایی که بی هماهنگی مالک انجام نمی‌شوند

- تغییر هر قاعدهٔ بخش ۱۰-۱. به‌ویژه این‌ها:
  - مسیر مبلغ؛
  - فاز ۰ صدا؛
  - مرزهای یادگیری؛
  - قواعد فایل پارسیان.
- هر ثبت، معکوس یا حذف سند در دفترهای روی سایت. آزمون فقط با `dismiss` و بی ثبت انجام می‌شود، مگر مالک بگوید.
- پاک‌کردن یا بازنویسی تاریخچهٔ git، force-push، یا حذف شاخه‌ها و stashها.
- commit کردن هر دادهٔ واقعی مشتری: بکاپ، نام، کد اقتصادی یا مبلغ واقعی.
- خواندن جدول‌های راز پارسیان.
- خرید یا تغییر پلن سرویس‌ها (OpenAI، Railway) و تغییر Variables روی Railway.
- کوچک‌کردن دستور «تحلیل کن»، تغییر مدل‌ها، یا حذف Gemini.
- شروع فاز تازه بی معیار پذیرش فاز قبل، یا شروع سامانهٔ مؤدیان.
- تغییر کد در پاسخ به «بررسی کن».

### گام ۴ — چطور بی آسیب ادامه دهی

1. **کار کوچک و قابل برگشت:** هر commit یک کار، با پیام انگلیسی روشن، به سبک commitهای موجود.
2. **آزمون پیش از کد:** آزمون خانوادگی‌ای بنویس که اول قرمز باشد.
3. **دروازه:** `npm test` (۰ شکست) و `npm run build`. آزمون‌های فاز ۰ نباید هیچ تغییری بخورند، مگر برای سخت‌تر شدن.
4. **انتشار:** push به `main`، صبر برای CI، سنجش `/api/health`. اگر گیر کرد، بخش ۸-۳.
5. **اثبات روی سایت** برای هر چیزی که با AI یا دادهٔ واقعی سروکار دارد: کش مدل، `dismiss`، و کل ۱۰۰ گفته در برابر دور قبل.
6. **ثبت دانش:**
   - تصمیم و وضعیت در همین سند؛
   - ریز کار در `docs/project-progress.md`؛
   - اعضای پوشش‌داده و پوشش‌نیافتهٔ خانواده در گزارش نهایی؛
   - سپس `graphify update .` و commit خروجی آن.
7. **وقتی شک داری، بپرس.** حدس در این پروژه یعنی دادهٔ مالی غلط.

---

## ۱۵. پیوست: نقشهٔ سندها

| مسیر | محتوا |
|---|---|
| `docs/README.md` | فهرست همهٔ سندهای `docs/` با یک خط توضیح |
| `docs/project-progress.md` | دفتر روزانهٔ پیشرفت (جدید به قدیم) |
| `docs/firm-roadmap.md`، `docs/product-roadmap.md`، `docs/product-scope.md` | محصول و فازها |
| `docs/architecture-layers.md`، `docs/ai-event-understanding.md`، `docs/voice-entry.md` | معماری |
| `docs/decision-engine/` | طرح و تصمیم‌های موتور تصمیم (wp0 تا wp2) |
| `docs/testing/` | گزارش آزمون‌های زنده و مجموعه‌های سناریو (JSON و xlsx) |
| `docs/plans/` | سند طرح پروژه (PDF): «نسخه ۲» سند مرجع اولیه است، و «بر پایهٔ خانواده‌های اقتصادی» |
| `docs/reports/` | گزارش‌های جامع بررسی و آزمون ۱۰۰ سناریو (docx) |
| `docs/brand/` | نماد DNA، لوگوی «رقوم» (رد شده) و پژوهش نام‌گذاری در `naming/` |
| `docs/research/` | یادداشت‌های پژوهشی (فهرست امکانات حسابداری شرکتی) |
| `docs/archive/screenshots/` | تصویرهای قدیمی رابط برای سابقه |
| سایر `docs/*.md` | هر حوزه یک سند: دفتر کل، فاکتور، بانک، انبار، مالیات، استهلاک، بستن سال، پشتیبان، امنیت، نقش‌ها، … |
