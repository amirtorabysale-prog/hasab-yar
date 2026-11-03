// گزارش مشکل: از هر صفحهٔ حساب‌یار، با متن، صدای ضبط‌شده یا تصویر.
//
// گزارش‌ها در دیتابیس مرکزی (controlDb) می‌نشینند، نه در پروندهٔ هر دفتر: مدیر
// سامانه باید گزارش همهٔ دفترها را یک‌جا ببیند، و پاک یا بازیابی‌شدن یک پرونده
// نباید گزارش مشکلِ همان پرونده را ببرد.
//
// پیوست‌ها:
//  - نوع فایل از خودِ بایت‌ها خوانده می‌شود، نه از ادعای مرورگر؛ نوع ذخیره‌شده و
//    نوعی که بعداً پس داده می‌شود همان نوع تشخیص‌داده‌شده است. SVG و HTML پذیرفته
//    نمی‌شوند، چون از همین دامنه پس داده می‌شوند و می‌توانند اسکریپت اجرا کنند.
//  - نام فایلِ کاربر هیچ‌جا به کار نمی‌رود؛ فایل در دیتابیس است، نه روی دیسک.
//  - هر کس فقط پیوست گزارش خودش را می‌گیرد؛ مدیر سامانه همه را.

export const REPORT_LIMITS = Object.freeze({
  descriptionMax: 4000,
  // متن کوتاه‌تر از این بی‌صدا معنا ندارد («خطا»)؛ با صدا متن اختیاری است.
  descriptionMinWithoutAudio: 5,
  audioBytesMax: 5 * 1024 * 1024,
  imageBytesMax: 5 * 1024 * 1024,
  audioSecondsMax: 300,
  contextBytesMax: 16 * 1024,
  perUserPerHour: 20,
});

export const REPORT_STATUSES = Object.freeze(['new', 'seen', 'in-progress', 'resolved', 'wont-fix']);
export const REPORT_STATUS_LABELS = Object.freeze({
  new: 'رسیده', seen: 'دیده شد', 'in-progress': 'در دست رفع', resolved: 'رفع شد', 'wont-fix': 'رفع نمی‌شود',
});

function reportError(message, code = 'PROBLEM_REPORT_INVALID', status = 400) {
  return Object.assign(new Error(message), { code, status });
}

const startsWith = (buffer, bytes, offset = 0) => bytes.every((value, index) => buffer[offset + index] === value);
const ascii = (buffer, start, end) => buffer.subarray(start, end).toString('latin1');

/** نوع واقعی صدا از امضای ابتدای فایل؛ ناشناخته یعنی null. */
export function sniffAudio(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  if (startsWith(buffer, [0x1a, 0x45, 0xdf, 0xa3])) return 'audio/webm';
  if (ascii(buffer, 0, 4) === 'OggS') return 'audio/ogg';
  if (ascii(buffer, 0, 4) === 'RIFF' && ascii(buffer, 8, 12) === 'WAVE') return 'audio/wav';
  // Safari با MediaRecorder فایل mp4 (AAC) می‌سازد.
  if (ascii(buffer, 4, 8) === 'ftyp') return 'audio/mp4';
  if (ascii(buffer, 0, 3) === 'ID3' || (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)) return 'audio/mpeg';
  return null;
}

/** نوع واقعی تصویر؛ فقط سه قالب بی‌اسکریپت. */
export function sniffImage(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  if (startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(buffer, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (ascii(buffer, 0, 4) === 'RIFF' && ascii(buffer, 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export function ensureProblemReportSchema(database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS problem_reports (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      workspace_id TEXT,
      description TEXT NOT NULL DEFAULT '',
      screen TEXT NOT NULL DEFAULT '',
      section TEXT NOT NULL DEFAULT '',
      context_json TEXT NOT NULL DEFAULT '{}',
      release_sha TEXT NOT NULL DEFAULT '',
      user_agent TEXT NOT NULL DEFAULT '',
      audio BLOB,
      audio_type TEXT,
      audio_seconds REAL,
      image BLOB,
      image_type TEXT,
      status TEXT NOT NULL DEFAULT 'new',
      admin_note TEXT NOT NULL DEFAULT '',
      updated_by TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_problem_reports_user ON problem_reports(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_problem_reports_status ON problem_reports(status, created_at);
  `);
}

const text = (value, max) => String(value ?? '').replace(/\u0000/g, '').trim().slice(0, max);

/**
 * زمینهٔ فنی که رابط خودکار می‌فرستد (صفحه، اندازهٔ پنجره، آخرین خطاها). فقط
 * کلیدهای شناخته‌شده و با سقف طول نگه داشته می‌شوند؛ بقیه دور ریخته می‌شود تا
 * کسی از این راه دادهٔ دلخواه انبار نکند.
 */
export function cleanContext(raw) {
  let value = raw;
  if (typeof value === 'string') {
    if (value.length > REPORT_LIMITS.contextBytesMax) value = '{}';
    try { value = JSON.parse(value || '{}'); } catch { value = {}; }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) value = {};
  const errors = Array.isArray(value.errors) ? value.errors.slice(-10).map((item) => ({
    at: text(item?.at, 40), kind: text(item?.kind, 20), method: text(item?.method, 10), path: text(item?.path, 200),
    status: Number.isFinite(Number(item?.status)) ? Number(item.status) : null, code: text(item?.code, 60), message: text(item?.message, 300),
  })) : [];
  return {
    path: text(value.path, 300),
    // نام صفحه برای انسان («دفتر مالی › فاکتورها»)، همان که کاربر بالای صفحه دید.
    where: text(value.where, 120),
    viewport: text(value.viewport, 30),
    online: value.online === false ? false : value.online === true ? true : null,
    theme: text(value.theme, 20),
    experience: text(value.experience, 20),
    language: text(value.language, 20),
    trigger: text(value.trigger, 40),
    errors,
  };
}

/** ورودی گزارش تازه؛ خطای کاربرپسند برای هر ایراد. */
export function validateReport({ description = '', audio = null, image = null, audioSeconds = null } = {}) {
  const body = text(description, REPORT_LIMITS.descriptionMax + 1);
  if (body.length > REPORT_LIMITS.descriptionMax) throw reportError(`توضیح حداکثر ${REPORT_LIMITS.descriptionMax} نویسه است.`);
  let audioType = null;
  if (audio) {
    if (audio.length > REPORT_LIMITS.audioBytesMax) throw reportError('فایل صدا بیش از سقف مجاز است؛ کوتاه‌تر ضبط کن.', 'UPLOAD_TOO_LARGE', 413);
    audioType = sniffAudio(audio);
    if (!audioType) throw reportError('فایل صدا قابل خواندن نیست؛ دوباره ضبط کن.');
  }
  let imageType = null;
  if (image) {
    if (image.length > REPORT_LIMITS.imageBytesMax) throw reportError('تصویر بیش از ۵ مگابایت است.', 'UPLOAD_TOO_LARGE', 413);
    imageType = sniffImage(image);
    if (!imageType) throw reportError('فقط تصویر PNG، JPEG یا WebP پذیرفته می‌شود.');
  }
  if (!audio && body.length < REPORT_LIMITS.descriptionMinWithoutAudio) {
    throw reportError('چند کلمه بنویس که چه شد، یا صدایت را ضبط کن.', 'PROBLEM_REPORT_EMPTY');
  }
  const seconds = Number(audioSeconds);
  return {
    description: body,
    audioType,
    imageType,
    audioSeconds: audio && Number.isFinite(seconds) && seconds > 0 ? Math.min(REPORT_LIMITS.audioSecondsMax, Math.round(seconds * 10) / 10) : null,
  };
}

export function createReport(database, values, { id, userId, workspaceId = null, releaseSha = '', userAgent = '', now = new Date() }) {
  ensureProblemReportSchema(database);
  if (!userId) throw reportError('برای گزارش مشکل وارد حساب شو.', 'AUTH_REQUIRED', 401);
  const hourAgo = new Date(now.getTime() - 3_600_000).toISOString();
  const recent = Number(database.prepare('SELECT COUNT(*) AS count FROM problem_reports WHERE user_id=? AND created_at>=?').get(userId, hourAgo)?.count || 0);
  if (recent >= REPORT_LIMITS.perUserPerHour) throw reportError('در یک ساعت گذشته گزارش زیادی فرستادی؛ کمی بعد دوباره امتحان کن.', 'PROBLEM_REPORT_RATE_LIMIT', 429);
  const clean = validateReport(values);
  const context = cleanContext(values.context);
  const stamp = now.toISOString();
  database.prepare(`INSERT INTO problem_reports (id,user_id,workspace_id,description,screen,section,context_json,release_sha,user_agent,
    audio,audio_type,audio_seconds,image,image_type,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    id, userId, workspaceId, clean.description, text(values.screen, 60), text(values.section, 60), JSON.stringify(context),
    text(releaseSha, 40), text(userAgent, 300), values.audio || null, clean.audioType, clean.audioSeconds,
    values.image || null, clean.imageType, stamp, stamp,
  );
  return getReport(database, id);
}

const SUMMARY_COLUMNS = `id,user_id AS userId,workspace_id AS workspaceId,description,screen,section,context_json AS contextJson,
  release_sha AS releaseSha,user_agent AS userAgent,audio_type AS audioType,audio_seconds AS audioSeconds,image_type AS imageType,
  status,admin_note AS adminNote,updated_by AS updatedBy,created_at AS createdAt,updated_at AS updatedAt`;

function shape(row) {
  if (!row) return null;
  const { contextJson, ...rest } = row;
  let context = {};
  try { context = JSON.parse(contextJson || '{}'); } catch { context = {}; }
  return {
    ...rest, context, hasAudio: Boolean(row.audioType), hasImage: Boolean(row.imageType),
    statusLabel: REPORT_STATUS_LABELS[row.status] || row.status,
  };
}

export function getReport(database, id) {
  ensureProblemReportSchema(database);
  return shape(database.prepare(`SELECT ${SUMMARY_COLUMNS} FROM problem_reports WHERE id=?`).get(String(id || '')));
}

/** گزارش‌های خود کاربر، تازه‌ترین اول. */
export function listOwnReports(database, userId, { limit = 20 } = {}) {
  ensureProblemReportSchema(database);
  return database.prepare(`SELECT ${SUMMARY_COLUMNS} FROM problem_reports WHERE user_id=? ORDER BY created_at DESC LIMIT ?`)
    .all(String(userId || ''), Math.max(1, Math.min(100, Number(limit) || 20))).map(shape);
}

/** صندوق مدیر سامانه: همهٔ دفترها؛ `status: 'open'` یعنی هر چه هنوز رفع یا بسته نشده. */
export function listAllReports(database, { status = 'open', limit = 100 } = {}) {
  ensureProblemReportSchema(database);
  const conditions = [];
  const parameters = [];
  if (status === 'open') conditions.push("status NOT IN ('resolved','wont-fix')");
  else if (REPORT_STATUSES.includes(status)) { conditions.push('status=?'); parameters.push(status); }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const items = database.prepare(`SELECT ${SUMMARY_COLUMNS} FROM problem_reports ${where} ORDER BY created_at DESC LIMIT ?`)
    .all(...parameters, Math.max(1, Math.min(500, Number(limit) || 100))).map(shape);
  const counts = Object.fromEntries(REPORT_STATUSES.map((item) => [item, 0]));
  for (const row of database.prepare('SELECT status,COUNT(*) AS count FROM problem_reports GROUP BY status').all()) counts[row.status] = Number(row.count);
  return { items, counts };
}

export function updateReport(database, id, values = {}, { updatedBy = null, now = new Date() } = {}) {
  ensureProblemReportSchema(database);
  const current = getReport(database, id);
  if (!current) return null;
  const status = values.status === undefined ? current.status : String(values.status);
  if (!REPORT_STATUSES.includes(status)) throw reportError('وضعیت گزارش معتبر نیست.');
  const adminNote = values.adminNote === undefined ? current.adminNote : text(values.adminNote, 1000);
  database.prepare('UPDATE problem_reports SET status=?,admin_note=?,updated_by=?,updated_at=? WHERE id=?')
    .run(status, adminNote, updatedBy, now.toISOString(), current.id);
  return getReport(database, current.id);
}

/**
 * پیوست صدا یا تصویر، فقط برای صاحب گزارش یا مدیر سامانه. گزارش دیگری که وجود
 * دارد ولی مال این کاربر نیست همان «پیدا نشد» را می‌گیرد تا وجودش هم لو نرود.
 */
export function reportAttachment(database, id, kind, { userId, isAdmin = false }) {
  ensureProblemReportSchema(database);
  if (!['audio', 'image'].includes(kind)) return null;
  const row = database.prepare(`SELECT user_id AS userId,${kind} AS data,${kind}_type AS type FROM problem_reports WHERE id=?`).get(String(id || ''));
  if (!row || !row.data || !row.type) return null;
  if (!isAdmin && row.userId !== userId) return null;
  return { data: Buffer.from(row.data), type: row.type };
}

/** شمار گزارش‌های رسیده‌ای که مدیر هنوز ندیده؛ نشانِ کنار دکمه. */
export function newReportCount(database) {
  ensureProblemReportSchema(database);
  return Number(database.prepare("SELECT COUNT(*) AS count FROM problem_reports WHERE status='new'").get()?.count || 0);
}
