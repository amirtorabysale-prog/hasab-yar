/**
 * دفتر رویدادهای امنیتی و صندوق خطاهای سرور.
 *
 * چرا جدا از `audit_log`: آن جدول دفتر کار حسابداری هر پرونده است و با پشتیبان
 * پرونده جابه‌جا می‌شود. رویداد امنیتی مال سامانه است، نه پرونده: «چه کسی کی وارد
 * شد، کجا رد شد، چه کسی رمزش را عوض کرد». در پایگاه کنترل می‌ماند و هرگز در
 * پشتیبان پرونده نمی‌رود.
 *
 * آنچه ذخیره نمی‌شود: رمز، توکن، نام کاربری خامِ تلاش ناموفق، IP خام. شبکه با
 * همان اثرانگشت HMAC محدودساز ورود (`security.js`) شناخته می‌شود؛ یعنی می‌شود
 * گفت «این بیست تلاش از یک‌جا بود» بی‌آنکه نشانی کسی نگه داشته شود.
 *
 * خطای سرور: هر خطای ۵۰۰ با شکل نشانی (شناسه‌ها به `:id`) و کد خطا گروه می‌شود و
 * شمارش می‌خورد. این همان «مانیتورینگ خطا» است، بی‌فرستادن داده به سرویس بیرونی؛
 * مدیر سامانه در تنظیمات می‌بیند چه چیزی چند بار شکست.
 */
import { createHash } from 'node:crypto';
import { redact, redactText } from './log.js';

const EVENT_RETENTION_DAYS = 180;
const ERROR_RETENTION_DAYS = 30;

export const SECURITY_EVENT_TYPES = Object.freeze([
  'login-success', 'login-failure', 'login-blocked', 'logout', 'password-changed', 'password-change-failed', 'password-rehashed',
  'session-revoked', 'sessions-revoked-others', 'workspace-forbidden', 'role-forbidden',
  'csrf-rejected', 'origin-rejected', 'rate-limited', 'ai-budget-exceeded', 'input-rejected',
  'member-added', 'member-updated', 'member-removed', 'invitation-accepted', 'invitation-declined', 'workspace-creation-changed', 'workspace-created', 'workspace-archived', 'workspace-restored',
  'backup-exported', 'backup-restored',
  'terms-accepted', 'data-exported', 'account-deletion-requested', 'account-deletion-cancelled', 'account-deletion-rejected', 'account-deleted',
]);

export function ensureSecurityEventSchema(database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS security_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at TEXT NOT NULL,
      type TEXT NOT NULL,
      user_id TEXT,
      workspace_id TEXT,
      network TEXT,
      detail TEXT NOT NULL DEFAULT '{}'
    );
    CREATE INDEX IF NOT EXISTS idx_security_events_at ON security_events(at);
    CREATE INDEX IF NOT EXISTS idx_security_events_user ON security_events(user_id, at);
    CREATE TABLE IF NOT EXISTS server_errors (
      fingerprint TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      message TEXT NOT NULL,
      method TEXT NOT NULL,
      route TEXT NOT NULL,
      first_at TEXT NOT NULL,
      last_at TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 1,
      last_request_id TEXT,
      sample_stack TEXT,
      resolved_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_server_errors_last ON server_errors(last_at);
  `);
}

const days = (count) => count * 24 * 60 * 60 * 1000;
let lastPrune = 0;

function prune(database, now) {
  if (now.getTime() - lastPrune < 60 * 60 * 1000) return;
  lastPrune = now.getTime();
  database.prepare('DELETE FROM security_events WHERE at<?').run(new Date(now.getTime() - days(EVENT_RETENTION_DAYS)).toISOString());
  database.prepare('DELETE FROM server_errors WHERE last_at<?').run(new Date(now.getTime() - days(ERROR_RETENTION_DAYS)).toISOString());
}

/**
 * ثبت رویداد هرگز درخواست را نمی‌شکند: اگر نوشتن شکست، فقط در لاگ می‌ماند.
 * نوع ناشناخته خطای برنامه‌نویسی است و همان‌جا پرتاب می‌شود تا در آزمون دیده شود.
 */
export function recordSecurityEvent(database, { type, userId = null, workspaceId = null, network = null, detail = {} }, now = new Date()) {
  if (!SECURITY_EVENT_TYPES.includes(type)) throw new Error(`Unknown security event type: ${type}`);
  try {
    database.prepare('INSERT INTO security_events (at,type,user_id,workspace_id,network,detail) VALUES (?,?,?,?,?,?)')
      .run(now.toISOString(), type, userId, workspaceId, network ? String(network).slice(0, 16) : null, JSON.stringify(redact(detail) || {}));
    prune(database, now);
  } catch (error) {
    console.error(JSON.stringify({ level: 'error', event: 'security-event-write-failed', type, message: redactText(error?.message || error) }));
  }
}

export function listSecurityEvents(database, { userId = '', type = '', before = '', limit = 100 } = {}) {
  const clauses = [];
  const values = [];
  if (userId) { clauses.push('e.user_id=?'); values.push(String(userId)); }
  if (type) { clauses.push('e.type=?'); values.push(String(type)); }
  if (before) { clauses.push('e.id<?'); values.push(Number(before) || 0); }
  const size = Math.min(500, Math.max(1, Number(limit) || 100));
  return database.prepare(`SELECT e.id,e.at,e.type,e.user_id AS userId,u.username,e.workspace_id AS workspaceId,w.name AS workspaceName,
      e.network,e.detail FROM security_events e
    LEFT JOIN users u ON u.id=e.user_id LEFT JOIN workspaces w ON w.id=e.workspace_id
    ${clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''} ORDER BY e.id DESC LIMIT ?`).all(...values, size)
    .map((row) => ({ ...row, detail: JSON.parse(row.detail || '{}') }));
}

/** شکل نشانی بی‌شناسه: `/api/transactions/9b1c…/correct` → `/api/transactions/:id/correct`. */
export function routeShape(path) {
  return String(path || '').split('?')[0].split('/').map((part) => (
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(part) || /^\d+$/.test(part) || /^[A-Za-z0-9_-]{20,}$/.test(part) ? ':id' : part
  )).join('/').slice(0, 200);
}

export function recordServerError(database, { error, method = '', path = '', requestId = '' }, now = new Date()) {
  const code = String(error?.code || error?.name || 'SERVER_ERROR').slice(0, 80);
  const route = routeShape(path);
  const message = redactText(String(error?.message || error || '')).slice(0, 400);
  const fingerprint = createHash('sha256').update(`${method}|${route}|${code}|${message.replace(/\d+/g, '#').slice(0, 120)}`).digest('hex').slice(0, 32);
  const stack = error?.stack ? redactText(String(error.stack).split('\n').slice(0, 10).join('\n')).slice(0, 2000) : null;
  try {
    database.prepare(`INSERT INTO server_errors (fingerprint,code,message,method,route,first_at,last_at,count,last_request_id,sample_stack)
      VALUES (?,?,?,?,?,?,?,1,?,?)
      ON CONFLICT(fingerprint) DO UPDATE SET last_at=excluded.last_at,count=count+1,last_request_id=excluded.last_request_id,resolved_at=NULL`)
      .run(fingerprint, code, message, String(method).slice(0, 10), route, now.toISOString(), now.toISOString(), requestId || null, stack);
    prune(database, now);
  } catch { /* صندوق خطا نباید خودش خطای دوم بسازد */ }
  return fingerprint;
}

export function listServerErrors(database, { includeResolved = false, limit = 100 } = {}) {
  return database.prepare(`SELECT fingerprint,code,message,method,route,first_at AS firstAt,last_at AS lastAt,count,
      last_request_id AS lastRequestId,sample_stack AS sampleStack,resolved_at AS resolvedAt
    FROM server_errors ${includeResolved ? '' : 'WHERE resolved_at IS NULL'} ORDER BY last_at DESC LIMIT ?`)
    .all(Math.min(500, Math.max(1, Number(limit) || 100)));
}

export function resolveServerError(database, fingerprint, now = new Date()) {
  return Number(database.prepare('UPDATE server_errors SET resolved_at=? WHERE fingerprint=?').run(now.toISOString(), String(fingerprint || '')).changes || 0) > 0;
}
