# نقشهٔ دسترسی مسیرهای API

ساخته‌شده از خود Express با `node scripts/route-map.mjs` (۲۲ آبان ۱۴۰۵، ۳۲۶ مسیر). برای تازه کردن، همان فرمان را دوباره اجرا کن.

## مرزها، به ترتیب اجرا

1. **پیش از ورود** فقط سه مسیر: `GET /api/health`، `GET /api/auth/status`، `POST /api/auth/login`. همه با سقف شبکه، جز health.
2. **دروازهٔ نشست** (`server/index.js`): هر `/api` دیگر نشست معتبر می‌خواهد. پس از آن سقف کاربر، Origin و CSRF برای تغییردهنده‌ها می‌آیند.
3. **دروازهٔ دفتر:** دفتر از سرآیند `X-Workspace-Id`، سپس `?workspace=` (فقط GET)، سپس کوکی `hy_workspace` خوانده می‌شود و باید عضویت فعال کاربر باشد. سرآیند و querystring به دفتر دیگران ۴۰۳ می‌گیرند. کوکی کهنه به دفتر فعال خود کاربر برمی‌گردد. **دادهٔ هر دفتر در فایل دیتابیس خودش است** (`workspaces/<id>.sqlite`)، پس شناسهٔ دادهٔ دفتر دیگر در این دفتر اصلاً وجود ندارد.
4. **دروازهٔ نقش** (`minimumRoleForRequest` در `server/access.js`) و **مرز تجربه** (`pathNeedsProfessional`). ستون «کمترین نقش» و «فقط حرفه‌ای» در جدول پایین همین دو است.
5. **داخل مسیر:** مرزهای ویژه که در جدول دیده نمی‌شوند:
   - `requireSystemAdmin`: رویدادهای امنیتی، صندوق خطا، گزارش‌های همهٔ کاربران و تغییر وضعیتشان، بخش‌های سایت، پلن تجاری، پرتفوی پایلوت.
   - مالکیت دفتر هدف (`ownedWorkspace`): نام، بایگانی و بازگرداندن دفتر.
   - عضویت در همین دفتر: نقش و حذف عضو (`workspace_id` در هر کوئری).
   - مال خود کاربر: نشست‌ها، گزارش‌های مشکل خودش و پیوست‌هایشان، سابقهٔ ورود.
   - میز کار دفتر (`/api/firm/portfolio`): فقط عضویت‌های خود کاربر.

## جدول‌های پایگاه کنترل که به دفتر بسته‌اند

| جدول | کلید دفتر | چه کسی می‌خواند |
|---|---|---|
| `workspace_members` | `workspace_id` | دروازهٔ دفتر، فهرست اعضای همان دفتر |
| `workspace_invitations` | `workspace_id`، `user_id` | فهرست دعوت‌های همان دفتر (مالک و مدیر)؛ دعوت‌های خود کاربر با `user_id` نشست. هیچ پرس‌وجوی دسترسی این جدول را نمی‌خواند |
| `workspace_plans` | `workspace_id` | وضعیت تجاری همان دفتر؛ تغییر فقط مدیر سامانه |
| `firm_client_cache` | `workspace_id` | میز کار، فقط برای عضویت‌های کاربر |
| `problem_reports` | `workspace_id`، `user_id` | گزارش‌دهنده و مدیر سامانه |
| `idempotency_keys` | `user_id`، `workspace_id` | فقط همان کاربر و همان دفتر |
| `security_events`، `server_errors` | — | مدیر سامانه؛ هر کاربر رویدادهای ورود خودش |

**نکتهٔ ساختاری:** پایگاه کنترل همان پایگاه «دفتر اصلی» (`primary`) است. هر چیزی که در `audit_log` پایگاه کنترل نوشته شود، در دفتر کار و پشتیبان دفتر اصلی دیده می‌شود. برای همین رویداد سامانه هرگز در `audit_log` نوشته نمی‌شود. رویداد نام و بایگانی هر دفتر هم در فایل خود همان دفتر نوشته می‌شود.

## آزمون

`test/workspace-isolation.test.js`: همهٔ مسیرهای این جدول را از Express می‌خواند و برای هر کدام کاربر دفتر الف را با سرآیند و querystring دفتر ب می‌فرستد. هر مسیر تازه خودکار وارد آزمون می‌شود. شناسه‌های داده و کنترل دفتر ب، فهرست‌های بین‌دفتری و افزودن کاربر موجود هم جداگانه آزموده می‌شوند.

## یافته‌ها و اصلاح‌ها (۲۲ آبان ۱۴۰۵)

| یافته | شدت | اصلاح |
|---|---|---|
| مالک هر دفتر با افزودن یک کاربر موجود (حسابدار دفتر دیگر) نام نمایشی او را در کل سامانه عوض می‌کرد | متوسط | نام کاربر موجود دست نمی‌خورد |
| تغییر رمز همهٔ کاربران در `audit_log` پایگاه کنترل، یعنی دفتر کار و پشتیبان دفتر اصلی، نوشته می‌شد | کم | فقط در `security_events` |
| رویداد نام، بایگانی و بازگرداندن دفتر در دفتر *فعال* درخواست نوشته می‌شد. مالکی که از دفتر اصلی دفتر دیگرش را تغییر نام می‌داد، نام آن دفتر را در دفتر اصلی می‌گذاشت | کم | در فایل خود دفتر هدف |
| افزودن کاربر موجود رضایت او را نمی‌خواهد و وجود یک نام کاربری را آشکار می‌کند | تصمیم محصول | **پرسش باز از کاربر.** دفتر حسابداری باید بتواند یک حسابدار را به چند پرونده اضافه کند. دعوت با پذیرش، راه امن‌تر است |

## جدول مسیرها

{"at":"2026-11-13T11:12:23.467Z","level":"info","event":"migrations-complete","workspaces":1,"snapshot":{"taken":false,"reason":"disabled"}}
| روش | مسیر | کمترین نقش | فقط حرفه‌ای | پارامتر |
|---|---|---|---|---|
| GET | `/api/health` | viewer |  |  |
| GET | `/api/auth/status` | viewer |  |  |
| POST | `/api/auth/login` | viewer |  |  |
| POST | `/api/auth/logout` | viewer |  |  |
| POST | `/api/auth/password` | viewer |  |  |
| GET | `/api/auth/sessions` | viewer |  |  |
| DELETE | `/api/auth/sessions/:sessionId` | viewer |  | sessionId |
| POST | `/api/auth/sessions/revoke-others` | viewer |  |  |
| GET | `/api/workspaces` | viewer |  |  |
| POST | `/api/workspaces` | viewer |  |  |
| GET | `/api/workspaces/archived` | viewer |  |  |
| PUT | `/api/workspaces/:id` | viewer |  | id |
| POST | `/api/workspaces/:id/archive` | viewer |  | id |
| POST | `/api/workspaces/:id/restore` | viewer |  | id |
| GET | `/api/workspace/members` | viewer |  |  |
| POST | `/api/workspace/members` | owner |  |  |
| PUT | `/api/workspace/experience` | accountant |  |  |
| PUT | `/api/workspace/members/:userId` | owner |  | userId |
| DELETE | `/api/workspace/members/:userId` | owner |  | userId |
| GET | `/api/account/invitations` | viewer |  |  |
| POST | `/api/account/invitations/:workspaceId/accept` | viewer |  | workspaceId (فقط دعوت خود کاربر) |
| POST | `/api/account/invitations/:workspaceId/decline` | viewer |  | workspaceId (فقط دعوت خود کاربر) |
| PUT | `/api/security/users/:userId/workspace-creation` | viewer |  | userId (فقط مدیر سامانه) |
| GET | `/api/financial-dna` | viewer | بله |  |
| GET | `/api/firm/portfolio` | viewer |  |  |
| GET | `/api/bootstrap` | viewer |  |  |
| GET | `/api/insights` | viewer |  |  |
| GET | `/api/reports` | viewer |  |  |
| GET | `/api/overview` | viewer |  |  |
| POST | `/api/alerts/:id/snooze` | viewer |  | id |
| POST | `/api/ask` | viewer |  |  |
| GET | `/api/commercial/status` | viewer |  |  |
| POST | `/api/commercial/admin/workspaces/:workspaceId` | owner |  | workspaceId |
| POST | `/api/pilot/checkins` | manager |  |  |
| GET | `/api/pilot/portfolio` | manager |  |  |
| GET | `/api/operations/overview` | manager |  |  |
| PATCH | `/api/settings` | manager |  |  |
| GET | `/api/settings/amount-unit` | viewer |  |  |
| PUT | `/api/settings/amount-unit` | accountant |  |  |
| POST | `/api/parse/text` | accountant |  |  |
| POST | `/api/parse/audio` | accountant |  |  |
| POST | `/api/voice/realtime/session` | accountant |  |  |
| POST | `/api/transactions/preview` | accountant |  |  |
| POST | `/api/transactions` | accountant |  |  |
| POST | `/api/transactions/unquantified-review` | accountant |  |  |
| POST | `/api/transactions/unmatched-settlement-review` | accountant |  |  |
| POST | `/api/transactions/composite-review` | accountant |  |  |
| POST | `/api/transactions/:id/topic-label` | accountant |  | id |
| GET | `/api/transactions` | viewer |  |  |
| GET | `/api/transactions/latest` | viewer |  |  |
| PUT | `/api/transactions/:id` | accountant |  | id |
| POST | `/api/transactions/:id/correct` | accountant |  | id |
| POST | `/api/transactions/:id/redo` | accountant |  | id |
| DELETE | `/api/transactions/:id` | accountant |  | id |
| POST | `/api/voice/metrics` | accountant |  |  |
| GET | `/api/voice/status` | viewer |  |  |
| GET | `/api/voice/stats` | viewer |  |  |
| GET | `/api/understanding/cases` | viewer |  |  |
| GET | `/api/understanding/report` | viewer |  |  |
| GET | `/api/understanding/cases/:id` | viewer |  | id |
| POST | `/api/understanding/cases` | accountant |  |  |
| POST | `/api/understanding/cases/:id/answers` | accountant |  | id |
| POST | `/api/understanding/cases/:id/retry` | accountant |  | id |
| POST | `/api/understanding/cases/:id/commit` | accountant |  | id |
| POST | `/api/understanding/cases/:id/send-to-accountant` | accountant |  | id |
| POST | `/api/understanding/cases/:id/dismiss` | accountant |  | id |
| POST | `/api/financial-events/intakes/:id/resolve` | accountant | بله | id |
| GET | `/api/confirmations` | viewer |  |  |
| POST | `/api/confirmations/:id/confirm` | accountant |  | id |
| POST | `/api/confirmations/:id/handover` | accountant |  | id |
| POST | `/api/confirmations/:id/answer` | accountant |  | id |
| GET | `/api/automation-policy` | viewer | بله |  |
| PUT | `/api/automation-policy/understanding` | manager | بله |  |
| PUT | `/api/automation-policy` | manager | بله |  |
| GET | `/api/financial-events/unidentified` | viewer | بله |  |
| POST | `/api/financial-events/unidentified/:lineId/resolve` | accountant | بله | lineId |
| POST | `/api/financial-events/unidentified/resolutions/:id/reverse` | accountant | بله | id |
| GET | `/api/financial-events/review-queue` | viewer | بله |  |
| GET | `/api/financial-events/:id/ai-conversation` | viewer | بله | id |
| POST | `/api/financial-events/:id/ai-proposal` | accountant | بله | id |
| POST | `/api/financial-events/:id/ai-feedback` | accountant | بله | id |
| POST | `/api/financial-events/:id/prior-basis` | manager | بله | id |
| POST | `/api/financial-events/:id/reviewed-journal` | accountant | بله | id |
| GET | `/api/financial-events/:id/audit` | viewer | بله | id |
| POST | `/api/financial-events/run-recognition` | accountant | بله |  |
| GET | `/api/financial-events/blocked-recognition` | viewer | بله |  |
| POST | `/api/financial-events/recognition-items/:key/catch-up` | accountant | بله | key |
| POST | `/api/financial-events/recognition-items/:key/release` | accountant | بله | key |
| GET | `/api/financial-events/unscheduled-balances` | viewer | بله |  |
| POST | `/api/financial-events/unscheduled-balances/:accountId/schedule` | accountant | بله | accountId |
| GET | `/api/financial-events/:id/decision` | viewer | بله | id |
| POST | `/api/financial-events/:id/answer` | accountant | بله | id |
| POST | `/api/financial-events/:id/approve` | accountant | بله | id |
| POST | `/api/financial-events/:id/reverse` | accountant | بله | id |
| POST | `/api/financial-events/:id/reject` | accountant | بله | id |
| POST | `/api/financial-events/:id/topic-label` | accountant | بله | id |
| GET | `/api/automation-rules` | viewer |  |  |
| POST | `/api/automation-rules` | accountant |  |  |
| DELETE | `/api/automation-rules/:id` | accountant |  | id |
| GET | `/api/learnings/history` | viewer | بله |  |
| POST | `/api/learnings/history/analyze` | accountant | بله |  |
| POST | `/api/learnings/history/forget` | manager | بله |  |
| POST | `/api/learnings/history/:id/decide` | manager | بله | id |
| GET | `/api/learnings` | viewer | بله |  |
| POST | `/api/learnings` | accountant | بله |  |
| PUT | `/api/learnings/:id` | accountant | بله | id |
| DELETE | `/api/learnings/:id` | accountant | بله | id |
| GET | `/api/ai-lessons` | viewer |  |  |
| GET | `/api/ai-lessons/threshold` | viewer |  |  |
| GET | `/api/ai-lessons/export` | viewer |  |  |
| POST | `/api/ai-lessons/threshold` | manager |  |  |
| POST | `/api/ai-lessons/:id/decide` | accountant |  | id |
| GET | `/api/accounting/accounts` | viewer | بله |  |
| GET | `/api/accounting/trial-balance` | viewer | بله |  |
| GET | `/api/accounting/reports/years` | viewer | بله |  |
| GET | `/api/accounting/imports` | viewer | بله |  |
| POST | `/api/accounting/imports/:sha/approve` | accountant | بله | sha |
| GET | `/api/accounting/reports/:kind` | viewer | بله | kind |
| GET | `/api/accounting/reports/:kind/export` | viewer | بله | kind |
| GET | `/api/accounting/journal` | viewer | بله |  |
| POST | `/api/accounting/journal` | accountant | بله |  |
| POST | `/api/accounting/journal/batch` | accountant | بله |  |
| GET | `/api/approval-requests` | viewer |  |  |
| POST | `/api/approval-requests` | accountant |  |  |
| POST | `/api/approval-requests/:id/decide` | accountant |  | id |
| POST | `/api/approval-requests/:id/cancel` | accountant |  | id |
| GET | `/api/accounting/journal/worklist` | viewer | بله |  |
| POST | `/api/accounting/journal/:id/approval` | manager | بله | id |
| GET | `/api/accounting/templates` | viewer | بله |  |
| POST | `/api/accounting/templates` | manager | بله |  |
| PUT | `/api/accounting/templates/:id` | manager | بله | id |
| DELETE | `/api/accounting/templates/:id` | manager | بله | id |
| GET | `/api/accounting/periods` | viewer | بله |  |
| POST | `/api/accounting/periods/:period/lock` | owner | بله | period |
| POST | `/api/accounting/periods/:period/reopen` | owner | بله | period |
| GET | `/api/accounting/year-close` | viewer | بله |  |
| POST | `/api/accounting/fiscal-year` | owner | بله |  |
| GET | `/api/accounting/year-close/:year` | viewer | بله | year |
| POST | `/api/accounting/year-close/:year/close` | owner | بله | year |
| GET | `/api/accounting/inventory-close/:year` | viewer | بله | year |
| POST | `/api/accounting/inventory-close/:year` | manager | بله | year |
| POST | `/api/accounting/year-close/:year/reopen` | owner | بله | year |
| GET | `/api/accounting/journal/:id/review-history` | viewer | بله | id |
| GET | `/api/timing-contracts` | viewer |  |  |
| POST | `/api/timing-contracts/notices/:periodKey/seen` | accountant |  | periodKey |
| GET | `/api/fixed-assets` | viewer | بله |  |
| PUT | `/api/fixed-assets/:assetKey` | accountant | بله | assetKey |
| POST | `/api/fixed-assets/depreciation` | accountant | بله |  |
| GET | `/api/chart/overview` | viewer | بله |  |
| POST | `/api/chart/template` | manager | بله |  |
| GET | `/api/import/template` | viewer | بله |  |
| POST | `/api/import/chart` | manager | بله |  |
| POST | `/api/import/analytics` | manager | بله |  |
| POST | `/api/import/opening-balances` | manager | بله |  |
| POST | `/api/import/parsian-backup/preview` | manager | بله |  |
| POST | `/api/import/parsian-backup/commit` | manager | بله |  |
| GET | `/api/import/parsian-backup/phase-b` | viewer | بله |  |
| POST | `/api/import/parsian-backup/phase-b` | manager | بله |  |
| POST | `/api/chart/import` | manager | بله |  |
| POST | `/api/chart/accounts` | manager | بله |  |
| PUT | `/api/chart/accounts/:id` | manager | بله | id |
| PUT | `/api/chart/mappings/:ledgerAccountId` | manager | بله | ledgerAccountId |
| POST | `/api/chart/analytics/attach` | manager | بله |  |
| POST | `/api/chart/mappings/bulk` | manager | بله |  |
| DELETE | `/api/chart/mappings` | manager | بله |  |
| POST | `/api/chart/mappings/suggest` | manager | بله |  |
| GET | `/api/chart/dimensions/balance` | viewer | بله |  |
| POST | `/api/chart/analytics` | manager | بله |  |
| PUT | `/api/chart/analytics/:id` | manager | بله | id |
| POST | `/api/chart/cost-centers` | manager | بله |  |
| PUT | `/api/chart/cost-centers/:id` | manager | بله | id |
| GET | `/api/topics/overview` | accountant |  |  |
| POST | `/api/topics/promotions/:id/decide` | manager |  | id |
| POST | `/api/topics/threshold` | manager |  |  |
| GET | `/api/topics/threshold` | accountant |  |  |
| GET | `/api/petty-cash` | viewer |  |  |
| POST | `/api/petty-cash` | manager |  |  |
| POST | `/api/petty-cash/voice` | manager |  |  |
| POST | `/api/petty-cash/:id/replenish` | manager |  | id |
| PUT | `/api/petty-cash/:id` | manager |  | id |
| POST | `/api/petty-cash/:id/close` | manager |  | id |
| POST | `/api/accounts/transfer` | manager |  |  |
| GET | `/api/cheques/guarantees` | viewer |  |  |
| GET | `/api/cheques` | viewer |  |  |
| POST | `/api/cheques` | accountant |  |  |
| POST | `/api/cheques/:id/clear` | accountant |  | id |
| POST | `/api/cheques/:id/bounce` | accountant |  | id |
| GET | `/api/cheques/calendar` | viewer |  |  |
| GET | `/api/cheques/:id/history` | viewer |  | id |
| POST | `/api/cheques/:id/deposit` | accountant |  | id |
| POST | `/api/cheques/:id/withdraw` | accountant |  | id |
| POST | `/api/cheques/:id/transfer` | accountant |  | id |
| POST | `/api/cheques/:id/resolve` | accountant |  | id |
| POST | `/api/cheques/:id/cancel` | accountant |  | id |
| GET | `/api/accounts` | viewer |  |  |
| GET | `/api/accounts/:id/card` | viewer |  | id |
| POST | `/api/accounts` | manager |  |  |
| PUT | `/api/accounts/:id` | manager |  | id |
| POST | `/api/capital-entries` | accountant |  |  |
| GET | `/api/reconciliation/imports` | viewer | بله |  |
| GET | `/api/reconciliation/imports/:id` | viewer | بله | id |
| POST | `/api/reconciliation/imports` | accountant | بله |  |
| POST | `/api/reconciliation/lines/:id/match` | accountant | بله | id |
| POST | `/api/reconciliation/lines/:id/create` | accountant | بله | id |
| GET | `/api/bank-sms/settings` | viewer |  |  |
| PUT | `/api/bank-sms/settings` | accountant |  |  |
| GET | `/api/bank-sms` | viewer |  |  |
| POST | `/api/bank-sms` | accountant |  |  |
| POST | `/api/bank-sms/:id/account` | accountant |  | id |
| POST | `/api/bank-sms/:id/match` | accountant |  | id |
| POST | `/api/bank-sms/:id/record` | accountant |  | id |
| POST | `/api/bank-sms/:id/ignore` | accountant |  | id |
| POST | `/api/bank-sms/:id/reopen` | accountant |  | id |
| POST | `/api/reconciliation/lines/:id/ignore` | accountant | بله | id |
| POST | `/api/reconciliation/imports/:id/close` | manager | بله | id |
| GET | `/api/closings` | viewer |  |  |
| GET | `/api/closings/preview` | viewer |  |  |
| POST | `/api/closings` | accountant |  |  |
| POST | `/api/tax/settle-vat` | accountant | بله |  |
| POST | `/api/tax/vat-refund-claim` | manager | بله |  |
| GET | `/api/payroll/personnel` | viewer |  |  |
| POST | `/api/payroll/personnel` | manager |  |  |
| PUT | `/api/payroll/personnel/:id` | manager |  | id |
| POST | `/api/payroll/personnel/:id/end` | manager |  | id |
| POST | `/api/payroll/personnel/:id/resume` | manager |  | id |
| GET | `/api/payroll` | viewer |  |  |
| POST | `/api/payroll/import` | manager |  |  |
| POST | `/api/payroll/:id/pay-salaries` | manager |  | id |
| POST | `/api/payroll/:id/pay/:kind` | manager |  | id، kind |
| DELETE | `/api/payroll/:id` | manager |  | id |
| GET | `/api/tax/rates` | viewer | بله |  |
| POST | `/api/tax/rates` | manager | بله |  |
| PUT | `/api/tax/rates/:id` | manager | بله | id |
| GET | `/api/tax/report` | viewer | بله |  |
| GET | `/api/tax-assistant/sources` | viewer |  |  |
| POST | `/api/tax-assistant/sources` | manager |  |  |
| PUT | `/api/tax-assistant/sources/:id` | manager |  | id |
| GET | `/api/tax-knowledge/documents` | viewer |  |  |
| GET | `/api/tax-knowledge/documents/:id` | viewer |  | id |
| POST | `/api/tax-knowledge/documents` | manager |  |  |
| GET | `/api/tax-knowledge/review-queue` | viewer |  |  |
| GET | `/api/tax-knowledge/versions/:id` | viewer |  | id |
| POST | `/api/tax-knowledge/versions/:id/publish` | manager |  | id |
| POST | `/api/tax-knowledge/versions/:id/reject` | manager |  | id |
| POST | `/api/tax-knowledge/relations` | manager |  |  |
| GET | `/api/tax-knowledge/citable` | viewer |  |  |
| GET | `/api/tax-assistant/questions` | viewer |  |  |
| POST | `/api/tax-assistant/questions` | viewer |  |  |
| POST | `/api/tax-assistant/questions/:id/resolve` | manager |  | id |
| GET | `/api/accountant-transfer/fields` | accountant | بله |  |
| GET | `/api/collaboration/overview` | accountant | بله |  |
| GET | `/api/collaboration/monthly-package` | accountant | بله |  |
| GET | `/api/collaboration/monthly-package/download` | accountant | بله |  |
| GET | `/api/accountant-transfer/overview` | accountant | بله |  |
| PUT | `/api/accountant-transfer/settings` | accountant | بله |  |
| POST | `/api/accountant-transfer/template` | manager | بله |  |
| POST | `/api/accountant-transfer/mappings/from-chart` | accountant | بله |  |
| PUT | `/api/accountant-transfer/mappings/:ledgerAccountId` | accountant | بله | ledgerAccountId |
| GET | `/api/accountant-transfer/batches` | accountant | بله |  |
| POST | `/api/accountant-transfer/batches` | accountant | بله |  |
| GET | `/api/accountant-transfer/batches/:id/download` | accountant | بله | id |
| POST | `/api/accountant-transfer/batches/:id/download` | accountant | بله | id |
| POST | `/api/accountant-transfer/batches/:id/status` | accountant | بله | id |
| GET | `/api/accountant-transfer/batches/:id/validations` | accountant | بله | id |
| POST | `/api/accountant-transfer/batches/:id/validations` | accountant | بله | id |
| POST | `/api/collaboration/requests` | accountant | بله |  |
| POST | `/api/collaboration/requests/:id/answer` | manager | بله | id |
| POST | `/api/collaboration/requests/:id/resolve` | accountant | بله | id |
| GET | `/api/contacts` | viewer |  |  |
| GET | `/api/contacts/:id/card` | viewer |  | id |
| POST | `/api/contacts` | accountant |  |  |
| PUT | `/api/contacts/:id` | accountant |  | id |
| DELETE | `/api/contacts/:id` | accountant |  | id |
| GET | `/api/obligations` | viewer |  |  |
| POST | `/api/obligations` | accountant |  |  |
| PUT | `/api/obligations/:id` | accountant |  | id |
| POST | `/api/contacts/:id/settle-balance` | accountant |  | id |
| POST | `/api/contacts/:id/partner-settle` | accountant |  | id |
| POST | `/api/obligations/:id/settle` | accountant |  | id |
| DELETE | `/api/obligations/:id` | accountant |  | id |
| GET | `/api/recurring` | viewer |  |  |
| POST | `/api/recurring` | accountant |  |  |
| DELETE | `/api/recurring/:id` | accountant |  | id |
| GET | `/api/invoices` | viewer |  |  |
| GET | `/api/invoices/parsian-archive` | viewer |  |  |
| GET | `/api/invoices/:id` | viewer |  | id |
| POST | `/api/invoices` | accountant |  |  |
| POST | `/api/invoices/:id/issue` | accountant |  | id |
| POST | `/api/invoices/:id/payments` | accountant |  | id |
| POST | `/api/invoices/:id/paid` | accountant |  | id |
| DELETE | `/api/invoices/:id` | accountant |  | id |
| GET | `/api/receipts` | viewer |  |  |
| GET | `/api/receipts/:id` | viewer |  | id |
| GET | `/api/receipts/:id/image` | viewer |  | id |
| POST | `/api/receipts` | accountant |  |  |
| PUT | `/api/receipts/:id` | accountant |  | id |
| POST | `/api/receipts/:id/confirm` | accountant |  | id |
| DELETE | `/api/receipts/:id` | accountant |  | id |
| GET | `/api/products` | viewer |  |  |
| GET | `/api/inventory/overview` | viewer |  |  |
| GET | `/api/production` | viewer |  |  |
| GET | `/api/production/plan` | viewer |  |  |
| POST | `/api/production` | accountant |  |  |
| POST | `/api/products` | accountant |  |  |
| PUT | `/api/products/:id` | accountant |  | id |
| POST | `/api/products/:id/stock` | accountant |  | id |
| GET | `/api/backups/status` | manager |  |  |
| POST | `/api/backups/export` | manager |  |  |
| POST | `/api/backups/preview` | owner |  |  |
| POST | `/api/backups/restore` | owner |  |  |
| POST | `/api/backups/snapshot` | manager |  |  |
| POST | `/api/office-pilot/heartbeat` | viewer |  |  |
| GET | `/api/office-pilot/baselines` | accountant | بله |  |
| POST | `/api/office-pilot/baselines` | accountant | بله |  |
| DELETE | `/api/office-pilot/baselines/:id` | manager | بله | id |
| GET | `/api/office-pilot/report` | accountant | بله |  |
| GET | `/api/office-pilot/report.xlsx` | accountant | بله |  |
| POST | `/api/problem-reports` | viewer |  |  |
| GET | `/api/problem-reports/mine` | viewer |  |  |
| GET | `/api/problem-reports/unseen-count` | viewer |  |  |
| GET | `/api/problem-reports` | viewer |  |  |
| PATCH | `/api/problem-reports/:id` | viewer |  | id |
| GET | `/api/problem-reports/:id/audio` | viewer |  | id |
| GET | `/api/problem-reports/:id/image` | viewer |  | id |
| GET | `/api/site-sections` | viewer |  |  |
| PUT | `/api/site-sections/:id` | viewer |  | id |
| GET | `/api/security/events` | viewer |  |  |
| GET | `/api/security/my-events` | viewer |  |  |
| GET | `/api/security/server-errors` | viewer |  |  |
| POST | `/api/security/server-errors/:fingerprint/resolve` | viewer |  | fingerprint |
