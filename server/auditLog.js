/**
 * تنها راه نوشتن در `audit_log`: با کاربر انجام‌دهنده و در زنجیرهٔ hash.
 *
 * کاربر: تا ۲۲ آبان ۱۴۰۵ جدول ستون کاربر نداشت و پنج جای کد هرکدام جدا در آن
 * می‌نوشتند؛ پس «چه کسی این دفتر را بازیابی کرد» از دفتر کار درنمی‌آمد. کاربر از زمینهٔ
 * درخواست خوانده می‌شود (`server/db/core.js` وصلش می‌کند) مگر فراخواننده صریحاً بدهد.
 * کار زمان‌بندی‌شدهٔ سرور کاربر ندارد و `NULL` می‌ماند.
 *
 * زنجیره: هر ردیف `chain_hash` = SHA-256 ردیف قبلی و همهٔ فیلدهای خودش. اگر کسی یک ردیف
 * را در فایل دیتابیس عوض یا حذف کند، `verifyAuditChain` جای شکستن را نشان می‌دهد.
 * **مرز صادقانه:** کسی که به فایل دیتابیس دسترسی نوشتن دارد می‌تواند کل زنجیره را از نو
 * بسازد. برای همین سر زنجیرهٔ هر دفتر روزی یک بار در لاگ Railway نوشته می‌شود
 * (`logAuditChainHeads` در `server/index.js`)، که بیرون از Volume است؛ زنجیرهٔ ازنوساخته
 * با سر ثبت‌شده در لاگ نمی‌خواند. ردیف‌های پیش از این ستون بی‌hash‌اند و «پیشین» شمرده می‌شوند.
 *
 * آزمون `test/audit-actor.test.js` نگه می‌دارد که هیچ فایل دیگری مستقیم در این جدول ننویسد.
 */
import { createHash, randomUUID } from 'node:crypto';

let actorResolver = () => null;
export function setAuditActorResolver(resolver) { actorResolver = typeof resolver === 'function' ? resolver : () => null; }

function addColumn(database, definition) {
  try { database.exec(`ALTER TABLE audit_log ADD COLUMN ${definition}`); } catch (error) {
    if (!/duplicate column name|no such table/i.test(error.message)) throw error;
  }
}

const ensured = new WeakSet();

/**
 * ستون‌های کاربر و زنجیره (و `created_at` برای جدول‌های خیلی قدیمی یا ساختهٔ دست).
 * هر نوشتن پیش از کار یک بار برای هر اتصال صدایش می‌زند، پس دیتابیسی که از مسیر
 * migration نگذشته (اسکریپت، دیتابیس دستی) هم نمی‌شکند.
 */
export function ensureAuditActorColumn(database) {
  addColumn(database, 'actor_id TEXT');
  addColumn(database, 'chain_hash TEXT');
  addColumn(database, 'created_at TEXT');
  ensured.add(database);
}

const sqliteNow = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

function chainHash(previous, row) {
  return createHash('sha256').update(JSON.stringify([
    previous || '', row.id, row.action, row.entityType, row.entityId, row.payload, row.actorId || '', row.createdAt,
  ])).digest('hex');
}

function lastHash(database) {
  return database.prepare('SELECT chain_hash AS hash FROM audit_log WHERE chain_hash IS NOT NULL ORDER BY rowid DESC LIMIT 1').get()?.hash || '';
}

export function writeAudit(database, { action, entityType, entityId, payload = {}, actorId } = {}) {
  if (!ensured.has(database)) ensureAuditActorColumn(database);
  const actor = actorId !== undefined ? actorId : actorResolver();
  const row = {
    id: randomUUID(), action: String(action), entityType: String(entityType), entityId: String(entityId),
    payload: JSON.stringify(payload ?? {}), actorId: actor ? String(actor) : null, createdAt: sqliteNow(),
  };
  const hash = chainHash(lastHash(database), row);
  database.prepare('INSERT INTO audit_log (id,action,entity_type,entity_id,payload,actor_id,created_at,chain_hash) VALUES (?,?,?,?,?,?,?,?)')
    .run(row.id, row.action, row.entityType, row.entityId, row.payload, row.actorId, row.createdAt, hash);
}

/**
 * ردیف دفتر کار از پشتیبان، با فیلدهای خودش ولی در انتهای زنجیرهٔ همین دیتابیس.
 *
 * بازیابی `audit_log` را پاک نمی‌کند (تاریخچهٔ بازیابی‌ها باید بماند) و ردیف‌های پشتیبان را
 * که این‌جا نیستند اضافه می‌کند. اگر با hash خود پشتیبان کپی می‌شدند، زنجیره پس از هر
 * بازیابی «شکسته» نشان داده می‌شد. ردیف تکراری (همان شناسه) نادیده گرفته می‌شود.
 */
export function appendRestoredAudit(database, source) {
  if (!ensured.has(database)) ensureAuditActorColumn(database);
  if (!source?.id || database.prepare('SELECT 1 FROM audit_log WHERE id=?').get(String(source.id))) return false;
  const row = {
    id: String(source.id), action: String(source.action ?? ''), entityType: String(source.entity_type ?? ''), entityId: String(source.entity_id ?? ''),
    payload: typeof source.payload === 'string' ? source.payload : JSON.stringify(source.payload ?? {}),
    actorId: source.actor_id ? String(source.actor_id) : null, createdAt: String(source.created_at || sqliteNow()),
  };
  database.prepare('INSERT INTO audit_log (id,action,entity_type,entity_id,payload,actor_id,created_at,chain_hash) VALUES (?,?,?,?,?,?,?,?)')
    .run(row.id, row.action, row.entityType, row.entityId, row.payload, row.actorId, row.createdAt, chainHash(lastHash(database), row));
  return true;
}

/** زنجیره را از اول می‌سنجد. `brokenAt` اولین ردیفی است که با ردیف قبلی‌اش نمی‌خواند. */
export function verifyAuditChain(database) {
  const rows = database.prepare(`SELECT id,action,entity_type AS entityType,entity_id AS entityId,payload,actor_id AS actorId,
    created_at AS createdAt,chain_hash AS hash FROM audit_log ORDER BY rowid`).all();
  let previous = '';
  let checked = 0;
  let legacy = 0;
  for (const row of rows) {
    if (!row.hash) {
      // ردیف بی‌hash پس از شروع زنجیره یعنی کسی آن را بیرون از این راه افزوده است.
      if (checked) return { ok: false, checked, legacy, brokenAt: row.id, reason: 'unchained-row', head: previous };
      legacy += 1;
      continue;
    }
    if (chainHash(previous, row) !== row.hash) return { ok: false, checked, legacy, brokenAt: row.id, reason: 'hash-mismatch', head: previous };
    previous = row.hash;
    checked += 1;
  }
  return { ok: true, checked, legacy, brokenAt: null, head: previous };
}
