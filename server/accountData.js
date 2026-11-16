/**
 * دادهٔ خود کاربر: خروجی «دادهٔ من»، درخواست حذف حساب، و سیاست نگهداری.
 *
 * مرز مهم: دادهٔ مالی مال دفتر است، نه مال کاربر. سند، تراکنش و دفتر کار دفتری که
 * کاربر در آن کار کرده با حذف حساب او پاک نمی‌شود (دفتر باید دفاترش را نگه دارد) و در
 * «دادهٔ من» هم نمی‌آید؛ خروجی دادهٔ دفتر همان پشتیبان و اکسل است که مدیر دفتر می‌گیرد.
 * این‌جا فقط چیزی است که دربارهٔ خود شخص نگه داشته می‌شود.
 *
 * حذف حساب یعنی: نشست‌ها و عضویت‌ها پاک، گزارش‌های مشکل او (با صدا و تصویر) پاک، نام
 * کاربری و نام نمایشی بی‌نام، رمز غیرقابل‌ورود. ردیف کاربر می‌ماند تا «ثبت‌کنندهٔ» سندهای
 * قبلی به شناسه‌ای معتبر اشاره کند، ولی دیگر به هیچ شخصی برنمی‌گردد.
 */
import { randomBytes, randomUUID } from 'node:crypto';

/** سیاست نگهداری، یک منبع برای کد، صفحهٔ حریم خصوصی و سند. روز؛ `null` یعنی تا حذف دستی. */
export const RETENTION = Object.freeze([
  Object.freeze({ id: 'sessions', label: 'نشست ورود', days: 7, enforced: 'خودکار' }),
  Object.freeze({ id: 'auth-attempts', label: 'شمارش تلاش ناموفق ورود (بی نام کاربری و IP خام)', days: 1, enforced: 'خودکار' }),
  Object.freeze({ id: 'idempotency', label: 'شناسهٔ عملیات برای جلوگیری از ثبت تکراری', days: 1, enforced: 'خودکار' }),
  Object.freeze({ id: 'server-errors', label: 'خطاهای سرور', days: 30, enforced: 'خودکار' }),
  Object.freeze({ id: 'security-events', label: 'رویدادهای امنیتی (ورود، تغییر رمز، دسترسی ردشده)', days: 180, enforced: 'خودکار' }),
  Object.freeze({ id: 'problem-report-attachments', label: 'صدا و تصویر گزارش مشکلِ بسته‌شده', days: 90, enforced: 'خودکار' }),
  Object.freeze({ id: 'voice', label: 'صدای ثبت گفتاری', days: 0, enforced: 'روی سرور ذخیره نمی‌شود؛ فقط برای تبدیل به متن پردازش می‌شود' }),
  Object.freeze({ id: 'offline-audio', label: 'صدای ضبط‌شده هنگام قطع اینترنت', days: null, enforced: 'فقط در مرورگر همان دستگاه، تا پردازش یا حذف' }),
  Object.freeze({ id: 'server-backups', label: 'پشتیبان خودکار رمزگذاری‌شده', days: null, enforced: 'به تنظیم BACKUP_RETENTION_DAYS (پیش‌فرض ۱۴ روز)' }),
  Object.freeze({ id: 'migration-snapshots', label: 'کپی پیش از به‌روزرسانی', days: null, enforced: 'دو نسخهٔ آخر' }),
  Object.freeze({ id: 'receipts', label: 'تصویر رسید', days: null, enforced: 'تا حذف دستی در همین صفحه' }),
  Object.freeze({ id: 'ledger', label: 'داده‌های مالی دفتر (سند، تراکنش، اشخاص، دفتر کار)', days: null, enforced: 'تا وقتی دفتر بخواهد؛ بایگانی دفتر داده را پاک نمی‌کند' }),
  Object.freeze({ id: 'account', label: 'حساب کاربری', days: null, enforced: 'تا درخواست حذف' }),
]);

const CLOSED_REPORT_STATUSES = ['resolved', 'wont-fix'];
const days = (count) => count * 24 * 60 * 60 * 1000;

export function ensureAccountDataSchema(database) {
  database.exec(`CREATE TABLE IF NOT EXISTS account_deletion_requests (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','cancelled','rejected')),
    created_at TEXT NOT NULL,
    decided_at TEXT,
    decided_by TEXT,
    note TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS idx_account_deletion_user ON account_deletion_requests(user_id, created_at);`);
}

const tableExists = (database, name) => Boolean(database.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name));

/** همهٔ آنچه دربارهٔ خود این کاربر نگه داشته می‌شود. رمز، هش و توکن هرگز در خروجی نیست. */
export function exportMyData(database, userId, now = new Date()) {
  const user = database.prepare('SELECT id,username,display_name AS displayName,created_at AS createdAt FROM users WHERE id=?').get(userId);
  if (!user) return null;
  const memberships = database.prepare(`SELECT workspaces.name AS workspace,workspace_members.role,workspace_members.created_at AS since,
      workspaces.archived_at AS archivedAt FROM workspace_members JOIN workspaces ON workspaces.id=workspace_members.workspace_id
    WHERE workspace_members.user_id=? ORDER BY workspace_members.created_at`).all(userId);
  const sessions = database.prepare('SELECT created_at AS createdAt,expires_at AS expiresAt FROM sessions WHERE user_id=? AND expires_at>? ORDER BY created_at')
    .all(userId, now.toISOString());
  const events = tableExists(database, 'security_events')
    ? database.prepare('SELECT at,type FROM security_events WHERE user_id=? ORDER BY id').all(userId) : [];
  const reports = tableExists(database, 'problem_reports')
    ? database.prepare(`SELECT description,screen,section,status,created_at AS createdAt,audio IS NOT NULL AS hasAudio,image IS NOT NULL AS hasImage
        FROM problem_reports WHERE user_id=? ORDER BY created_at`).all(userId).map((row) => ({ ...row, hasAudio: Boolean(row.hasAudio), hasImage: Boolean(row.hasImage) })) : [];
  const deletionRequests = database.prepare('SELECT status,reason,created_at AS createdAt,decided_at AS decidedAt FROM account_deletion_requests WHERE user_id=? ORDER BY created_at').all(userId);
  return {
    exportedAt: now.toISOString(),
    note: 'این فایل دادهٔ خود حساب شماست. داده‌های مالی هر دفتر مال همان دفتر است و مدیر دفتر آن را از «پشتیبان» یا خروجی اکسل می‌گیرد.',
    account: { username: user.username, displayName: user.displayName || '', createdAt: user.createdAt },
    memberships, sessions, securityEvents: events, problemReports: reports, deletionRequests,
    termsAcceptances: tableExists(database, 'legal_acceptances')
      ? database.prepare('SELECT version,accepted_at AS acceptedAt FROM legal_acceptances WHERE user_id=? ORDER BY accepted_at').all(userId) : [],
    retention: RETENTION,
  };
}

export function myDeletionRequest(database, userId) {
  return database.prepare(`SELECT id,status,reason,created_at AS createdAt FROM account_deletion_requests
    WHERE user_id=? AND status='open' ORDER BY created_at DESC LIMIT 1`).get(userId) || null;
}

const fail = (message, code, status = 400) => Object.assign(new Error(message), { code, status });

/**
 * چرا این کاربر الان قابل حذف نیست، یا `null`.
 * تنها مالک یک دفتر فعال اگر حذف شود، دفتر بی‌صاحب می‌ماند و هیچ‌کس نمی‌تواند عضو اضافه
 * کند یا پشتیبان بازیابی کند.
 */
export function deletionBlocker(database, userId, { systemAdminUsername = '' } = {}) {
  const user = database.prepare('SELECT username FROM users WHERE id=?').get(userId);
  if (!user) return { code: 'USER_NOT_FOUND', message: 'کاربر پیدا نشد.' };
  if (systemAdminUsername && user.username === systemAdminUsername) return { code: 'SYSTEM_ADMIN_ACCOUNT', message: 'حساب مدیر سامانه حذف نمی‌شود.' };
  const orphaned = database.prepare(`SELECT workspaces.name FROM workspace_members JOIN workspaces ON workspaces.id=workspace_members.workspace_id
    WHERE workspace_members.user_id=? AND workspace_members.role='owner' AND workspaces.archived_at IS NULL
      AND (SELECT COUNT(*) FROM workspace_members other WHERE other.workspace_id=workspaces.id AND other.role='owner')=1`).all(userId);
  if (orphaned.length) {
    return { code: 'SOLE_OWNER', message: `تنها مالک این دفترها هستی: ${orphaned.map((row) => `«${row.name}»`).join('، ')}. پیش از حذف حساب، مالک دیگری بگذار یا دفتر را بایگانی کن.`, workspaces: orphaned.map((row) => row.name) };
  }
  return null;
}

export function requestDeletion(database, userId, { reason = '', systemAdminUsername = '' } = {}, now = new Date()) {
  const blocker = deletionBlocker(database, userId, { systemAdminUsername });
  if (blocker) throw fail(blocker.message, blocker.code, 409);
  const existing = myDeletionRequest(database, userId);
  if (existing) return existing;
  const id = randomUUID();
  database.prepare('INSERT INTO account_deletion_requests (id,user_id,reason,created_at) VALUES (?,?,?,?)')
    .run(id, userId, String(reason || '').trim().slice(0, 500), now.toISOString());
  return myDeletionRequest(database, userId);
}

export function cancelDeletion(database, userId, now = new Date()) {
  return Number(database.prepare("UPDATE account_deletion_requests SET status='cancelled',decided_at=?,decided_by=? WHERE user_id=? AND status='open'")
    .run(now.toISOString(), userId, userId).changes || 0) > 0;
}

export function listDeletionRequests(database, { status = 'open' } = {}) {
  return database.prepare(`SELECT r.id,r.user_id AS userId,u.username,u.display_name AS displayName,r.reason,r.status,r.created_at AS createdAt,
      r.decided_at AS decidedAt,r.note FROM account_deletion_requests r LEFT JOIN users u ON u.id=r.user_id
    ${status === 'all' ? '' : 'WHERE r.status=?'} ORDER BY r.created_at DESC LIMIT 200`).all(...(status === 'all' ? [] : [status]));
}

/** حذف حساب: نشست، عضویت و گزارش‌ها پاک؛ هویت بی‌نام؛ ردیف برای ارجاع سندهای قبلی می‌ماند. */
export function eraseAccount(database, userId, { systemAdminUsername = '' } = {}) {
  const blocker = deletionBlocker(database, userId, { systemAdminUsername });
  if (blocker) throw fail(blocker.message, blocker.code, 409);
  const anonymous = `deleted-${randomBytes(6).toString('hex')}`;
  database.exec('BEGIN IMMEDIATE');
  try {
    database.prepare('DELETE FROM sessions WHERE user_id=?').run(userId);
    database.prepare('DELETE FROM workspace_members WHERE user_id=?').run(userId);
    if (tableExists(database, 'workspace_invitations')) database.prepare('DELETE FROM workspace_invitations WHERE user_id=? OR invited_by=?').run(userId, userId);
    if (tableExists(database, 'problem_reports')) database.prepare('DELETE FROM problem_reports WHERE user_id=?').run(userId);
    if (tableExists(database, 'idempotency_keys')) database.prepare('DELETE FROM idempotency_keys WHERE user_id=?').run(userId);
    // رمز غیرقابل‌ورود: هیچ ورودی‌ای این هش را نمی‌سازد.
    database.prepare("UPDATE users SET username=?,display_name='کاربر حذف‌شده',password_hash=?,password_salt=?,must_change_password=1 WHERE id=?")
      .run(anonymous, randomBytes(64).toString('hex'), randomBytes(24).toString('hex'), userId);
    database.exec('COMMIT');
  } catch (error) { database.exec('ROLLBACK'); throw error; }
  return { anonymous };
}

export function decideDeletion(database, requestId, { action, decidedBy, note = '', systemAdminUsername = '' } = {}, now = new Date()) {
  const request = database.prepare("SELECT id,user_id AS userId FROM account_deletion_requests WHERE id=? AND status='open'").get(String(requestId || ''));
  if (!request) throw fail('درخواست باز پیدا نشد.', 'DELETION_REQUEST_NOT_FOUND', 404);
  if (!['complete', 'reject'].includes(action)) throw fail('اقدام معتبر نیست.', 'DELETION_ACTION_INVALID');
  if (action === 'complete') eraseAccount(database, request.userId, { systemAdminUsername });
  database.prepare('UPDATE account_deletion_requests SET status=?,decided_at=?,decided_by=?,note=? WHERE id=?')
    .run(action === 'complete' ? 'done' : 'rejected', now.toISOString(), decidedBy || null, String(note || '').trim().slice(0, 500), request.id);
  return { id: request.id, userId: request.userId, status: action === 'complete' ? 'done' : 'rejected' };
}

/** پاک‌سازی خودکار آنچه سیاست نگهداری برایش مدت گذاشته و جای دیگری پاک نمی‌شود. */
export function enforceRetention(database, now = new Date()) {
  const result = { reportAttachments: 0 };
  if (tableExists(database, 'problem_reports')) {
    const limit = RETENTION.find((item) => item.id === 'problem-report-attachments').days;
    const cutoff = new Date(now.getTime() - days(limit)).toISOString().replace('T', ' ').slice(0, 19);
    result.reportAttachments = Number(database.prepare(`UPDATE problem_reports SET audio=NULL,audio_type=NULL,audio_seconds=NULL,image=NULL,image_type=NULL
      WHERE status IN (${CLOSED_REPORT_STATUSES.map(() => '?').join(',')}) AND datetime(updated_at)<datetime(?) AND (audio IS NOT NULL OR image IS NOT NULL)`)
      .run(...CLOSED_REPORT_STATUSES, cutoff).changes || 0);
  }
  return result;
}
