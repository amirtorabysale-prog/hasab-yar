// پایلوت دفتر حسابداری: کارکرد حساب‌یار، اندازه‌گیری‌شده — نه گزارش‌شده.
//
// پایلوت قبلی (server/db/firm.js، savePilotCheckin) برای صاحب کسب‌وکار بود و عدد
// اصلی‌اش «چند دقیقه صرفه‌جویی کردی؟» را از خود کاربر می‌پرسید. برای ارائه به یک
// دفتر حسابداری، آن عدد ادعاست. این ماژول همه‌چیز را از خود دفتر می‌خواند:
//
//  - زمان کار در حساب‌یار: «زمان فعال» از تپش رابط (`pilot_activity`) — صفحه باز و
//    کاربر در ۹۰ ثانیهٔ اخیر کار کرده. زمان باز ماندن بی‌کار شمرده نمی‌شود.
//  - مبنای پارسیان: زمان‌سنج همان صفحه (`pilot_baselines`). حسابدار همان نوع کار را
//    در پارسیان زمان می‌گیرد و تعداد سندها را می‌گوید.
//  - دقت و کیفیت: از جدول‌های خود دفتر؛ ثبت آماده، صف حسابدار، برگشت و اصلاح.
//  - تحویل به پارسیان: بسته‌ها و آزمون ورودشان.
//
// قاعدهٔ DNA مالی اینجا هم هست: بدون دادهٔ کافی هیچ ادعایی ساخته نمی‌شود. زیر
// آستانه، عدد صرفه‌جویی `null` است و دلیلش گفته می‌شود — عدد ساختگی برای ارائه
// بدتر از نبودنش است، چون دفتر بر پایه‌اش تصمیم می‌گیرد.

export const PILOT_THRESHOLDS = Object.freeze({
  // سند کمتر از این، دقیقه‌به‌ازای‌سند را به نوسان یک روز بد گره می‌زند.
  documents: 20,
  // نیم ساعت کار فعال؛ کمتر از آن هنوز آشنایی با برنامه است، نه کار.
  activeSeconds: 30 * 60,
  // دست‌کم سه نشست زمان‌سنجی، تا یک نشست غیرعادی مبنا نشود.
  baselineSessions: 3,
  baselineDocuments: 20,
});

// تپش هر دقیقه حداکثر ۶۰ ثانیه می‌آورد؛ سقف روزانه جلوی عدد بادکرده از یک تب
// فراموش‌شده یا درخواست دست‌ساز را می‌گیرد.
export const HEARTBEAT_MAX_SECONDS = 60;
export const DAILY_ACTIVE_CAP_SECONDS = 14 * 3600;

// سندهایی که کار کاربر نیستند و خودِ سیستم از روی سند دیگری می‌سازد. شمردنشان
// «دقیقه به‌ازای سند» را بی‌دلیل خوب نشان می‌داد: هر فاکتور فروش کالا دو سند می‌شد.
export const DERIVED_SOURCE_TYPES = Object.freeze([
  'inventory_movement', 'recognition-schedule', 'depreciation', 'inventory-close', 'year-close',
  'opening_balance', 'opening_import', 'product_opening',
]);

const tableExists = (database, name) => Boolean(database.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name));
const count = (database, sql, ...parameters) => Number(database.prepare(sql).get(...parameters)?.count || 0);
const ratio = (part, whole) => (whole > 0 ? part / whole : null);

export function ensurePilotSchema(database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS pilot_activity (
      day TEXT NOT NULL,
      user_id TEXT NOT NULL,
      active_seconds INTEGER NOT NULL DEFAULT 0 CHECK(active_seconds >= 0),
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (day, user_id)
    );
    CREATE TABLE IF NOT EXISTS pilot_baselines (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      software TEXT NOT NULL DEFAULT 'پارسیان',
      started_at TEXT NOT NULL,
      ended_at TEXT NOT NULL,
      duration_seconds INTEGER NOT NULL CHECK(duration_seconds > 0),
      documents INTEGER NOT NULL CHECK(documents > 0),
      rows INTEGER NOT NULL DEFAULT 0,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
}

/** تپش رابط: ثانیه‌های فعالِ دقیقهٔ گذشته، با سقف دقیقه و سقف روز. */
export function recordActivity(database, { userId, day, seconds }) {
  ensurePilotSchema(database);
  if (!userId || !/^\d{4}-\d{2}-\d{2}$/.test(String(day || ''))) return null;
  const value = Math.min(HEARTBEAT_MAX_SECONDS, Math.max(0, Math.round(Number(seconds) || 0)));
  if (!value) return null;
  database.prepare(`INSERT INTO pilot_activity (day,user_id,active_seconds) VALUES (?,?,MIN(?,?))
    ON CONFLICT(day,user_id) DO UPDATE SET active_seconds=MIN(?,active_seconds+excluded.active_seconds),updated_at=CURRENT_TIMESTAMP`)
    .run(day, userId, value, DAILY_ACTIVE_CAP_SECONDS, DAILY_ACTIVE_CAP_SECONDS);
  return database.prepare('SELECT active_seconds AS activeSeconds FROM pilot_activity WHERE day=? AND user_id=?').get(day, userId);
}

export function saveBaseline(database, values = {}, { id, userId = null } = {}) {
  ensurePilotSchema(database);
  const startedAt = new Date(values.startedAt);
  const endedAt = new Date(values.endedAt);
  if (Number.isNaN(startedAt.getTime()) || Number.isNaN(endedAt.getTime())) throw pilotError('زمان شروع و پایان زمان‌سنجی معتبر نیست.');
  const durationSeconds = Math.round((endedAt.getTime() - startedAt.getTime()) / 1000);
  if (durationSeconds < 60) throw pilotError('نشست زمان‌سنجی دست‌کم یک دقیقه باید باشد.');
  if (durationSeconds > 12 * 3600) throw pilotError('نشست زمان‌سنجی بیش از دوازده ساعت پذیرفته نمی‌شود؛ زمان‌سنج را در پایان کار متوقف کن.');
  const documents = Math.round(Number(values.documents));
  if (!Number.isSafeInteger(documents) || documents < 1 || documents > 5000) throw pilotError('تعداد سندهای ثبت‌شده در این نشست را بنویس.');
  const rows = Math.max(0, Math.min(100_000, Math.round(Number(values.rows) || 0)));
  const software = String(values.software || 'پارسیان').trim().slice(0, 40) || 'پارسیان';
  database.prepare(`INSERT INTO pilot_baselines (id,user_id,software,started_at,ended_at,duration_seconds,documents,rows,note)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(id, userId, software, startedAt.toISOString(), endedAt.toISOString(), durationSeconds, documents, rows,
    String(values.note || '').trim().slice(0, 500));
  return listBaselines(database).find((item) => item.id === id);
}

export function listBaselines(database, { from = '', toExclusive = '' } = {}) {
  ensurePilotSchema(database);
  const conditions = [];
  const parameters = [];
  if (from) { conditions.push('started_at>=?'); parameters.push(from); }
  if (toExclusive) { conditions.push('started_at<?'); parameters.push(toExclusive); }
  return database.prepare(`SELECT id,user_id AS userId,software,started_at AS startedAt,ended_at AS endedAt,
    duration_seconds AS durationSeconds,documents,rows,note,created_at AS createdAt FROM pilot_baselines
    ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''} ORDER BY started_at DESC`).all(...parameters);
}

export function deleteBaseline(database, id) {
  ensurePilotSchema(database);
  return database.prepare('DELETE FROM pilot_baselines WHERE id=?').run(String(id || '')).changes > 0;
}

function pilotError(message, code = 'PILOT_INVALID', status = 400) {
  return Object.assign(new Error(message), { code, status });
}

/**
 * سندهای کار کاربر در بازه: سند عادی که در حساب‌یار ساخته شده — نه سند واردشده
 * از بکاپ پارسیان، نه معکوس، نه سندی که سیستم از روی سند دیگر می‌سازد.
 */
function documentFilter(database) {
  const imported = tableExists(database, 'parsian_imported_entries')
    ? 'AND journal_entries.id NOT IN (SELECT entry_id FROM parsian_imported_entries)' : '';
  return `journal_entries.entry_kind='normal' AND journal_entries.source_type NOT IN (${DERIVED_SOURCE_TYPES.map((item) => `'${item}'`).join(',')}) ${imported}`;
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((first, second) => first - second);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const moment = (value) => {
  const text = String(value || '');
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(text) ? text : `${text.replace(' ', 'T')}Z`).getTime();
};

/**
 * شاخص‌های یک پرونده در بازهٔ [from, toExclusive). همه از دادهٔ همان پرونده.
 * `from` و `toExclusive` لحظهٔ ISO هستند؛ `days` روزهای محلیِ همان بازه برای زمان فعال.
 */
export function workspacePilotMetrics(database, { from, toExclusive, fromDay, toDayExclusive }) {
  ensurePilotSchema(database);
  const range = [from, toExclusive];
  const inRange = (column) => `datetime(${column})>=datetime(?) AND datetime(${column})<datetime(?)`;

  // --- حجم کار ---
  const documents = count(database, `SELECT COUNT(*) AS count FROM journal_entries WHERE ${documentFilter(database)} AND ${inRange('journal_entries.created_at')}`, ...range);
  const documentsBySource = database.prepare(`SELECT source_type AS source,COUNT(*) AS count FROM journal_entries
    WHERE ${documentFilter(database)} AND ${inRange('journal_entries.created_at')} GROUP BY source_type ORDER BY count DESC`).all(...range)
    .map((row) => ({ source: row.source, count: Number(row.count) }));
  const captures = database.prepare(`SELECT COALESCE(NULLIF(source,''),'text') AS source,COUNT(*) AS count,
    SUM(CASE WHEN needs_review=0 THEN 1 ELSE 0 END) AS ready FROM transactions
    WHERE restored_from IS NULL AND COALESCE(source,'')<>'import' AND ${inRange('created_at')} GROUP BY 1 ORDER BY count DESC`).all(...range)
    .map((row) => ({ source: row.source, count: Number(row.count), ready: Number(row.ready || 0) }));
  // ثبتی که بعد حذف شد هم کار کاربر بوده و حذفش نشانهٔ کیفیت است؛ کنار گذاشتنش نرخ ثبت آماده را باد می‌کرد.
  const captureTotal = captures.reduce((sum, item) => sum + item.count, 0);
  const captureReady = captures.reduce((sum, item) => sum + item.ready, 0);
  const invoices = count(database, `SELECT COUNT(*) AS count FROM invoices WHERE ${inRange('created_at')}`, ...range);
  const cheques = tableExists(database, 'cheques') ? count(database, `SELECT COUNT(*) AS count FROM cheques WHERE ${inRange('created_at')} AND COALESCE(source,'') NOT LIKE 'parsian%'`, ...range) : 0;

  // --- صف حسابدار ---
  let queue = { created: 0, resolved: 0, posted: 0, rejected: 0, open: 0, medianResolveHours: null };
  if (tableExists(database, 'financial_events')) {
    const rows = database.prepare(`SELECT status,created_at AS createdAt,updated_at AS updatedAt FROM financial_events
      WHERE route='accountant-review' AND ${inRange('created_at')}`).all(...range);
    const resolved = rows.filter((row) => ['posted', 'rejected', 'reversed'].includes(row.status));
    queue = {
      created: rows.length,
      resolved: resolved.length,
      posted: rows.filter((row) => row.status === 'posted').length,
      rejected: rows.filter((row) => row.status === 'rejected').length,
      open: rows.filter((row) => row.status === 'pending').length,
      medianResolveHours: median(resolved.map((row) => (moment(row.updatedAt) - moment(row.createdAt)) / 3_600_000).filter((value) => Number.isFinite(value) && value >= 0)),
    };
  }

  // --- کیفیت: اصلاح، برگشت از کنترل، پیشنهاد AI ---
  const imported = tableExists(database, 'parsian_imported_entries') ? 'AND original.id NOT IN (SELECT entry_id FROM parsian_imported_entries)' : '';
  const corrections = count(database, `SELECT COUNT(*) AS count FROM journal_entries reversal JOIN journal_entries original ON original.id=reversal.reverses_entry_id
    WHERE reversal.entry_kind='reversal' ${imported} AND ${inRange('reversal.created_at')}`, ...range);
  const returned = count(database, `SELECT COUNT(*) AS count FROM journal_entries WHERE TRIM(COALESCE(return_reason,''))<>'' AND ${inRange('created_at')}`, ...range);
  const aiAccepted = count(database, `SELECT COUNT(*) AS count FROM audit_log WHERE action='accept-ai-proposal' AND ${inRange('created_at')}`, ...range);
  const aiRejected = count(database, `SELECT COUNT(*) AS count FROM audit_log WHERE action='reject-ai-proposal' AND ${inRange('created_at')}`, ...range);

  // --- تحویل به پارسیان ---
  let delivery = { batches: 0, delivered: 0, rows: 0, trialsPassed: 0, trialsFailed: 0 };
  if (tableExists(database, 'accounting_transfer_batches')) {
    const batches = database.prepare(`SELECT status,row_count AS rows FROM accounting_transfer_batches WHERE ${inRange('created_at')}`).all(...range);
    const trials = tableExists(database, 'accounting_transfer_validations')
      ? database.prepare(`SELECT outcome FROM accounting_transfer_validations WHERE ${inRange('created_at')}`).all(...range) : [];
    delivery = {
      batches: batches.length,
      delivered: batches.filter((row) => ['delivered', 'accepted'].includes(row.status)).length,
      rows: batches.reduce((sum, row) => sum + Number(row.rows || 0), 0),
      trialsPassed: trials.filter((row) => row.outcome === 'passed').length,
      trialsFailed: trials.filter((row) => row.outcome && row.outcome !== 'passed').length,
    };
  }

  // --- زمان ---
  const activity = database.prepare(`SELECT user_id AS userId,SUM(active_seconds) AS seconds,COUNT(*) AS days FROM pilot_activity
    WHERE day>=? AND day<? GROUP BY user_id`).all(fromDay, toDayExclusive)
    .map((row) => ({ userId: row.userId, seconds: Number(row.seconds || 0), days: Number(row.days || 0) }));
  const activeSeconds = activity.reduce((sum, item) => sum + item.seconds, 0);
  const baselines = listBaselines(database, { from, toExclusive });

  return {
    volume: { documents, documentsBySource, captures, captureTotal, captureReady, invoices, cheques },
    quality: {
      readyRate: ratio(captureReady, captureTotal),
      corrections, correctionRate: ratio(corrections, documents),
      returned, returnRate: ratio(returned, documents),
      aiAccepted, aiRejected, aiAcceptRate: ratio(aiAccepted, aiAccepted + aiRejected),
    },
    queue,
    delivery,
    time: { activeSeconds, activity },
    baseline: summarizeBaselines(baselines),
  };
}

export function summarizeBaselines(baselines = []) {
  const seconds = baselines.reduce((sum, item) => sum + Number(item.durationSeconds || 0), 0);
  const documents = baselines.reduce((sum, item) => sum + Number(item.documents || 0), 0);
  return { sessions: baselines.length, seconds, documents, secondsPerDocument: documents ? seconds / documents : null, items: baselines };
}

/**
 * مقایسهٔ حساب‌یار با مبنا، فقط با دادهٔ کافی.
 *
 * `reasons` می‌گوید چرا ادعا ساخته نشد؛ رابط همان را نشان می‌دهد تا کسی در ارائه
 * عدد خالی را «صفر درصد» نخواند.
 */
export function pilotComparison({ documents, activeSeconds, baseline, days }) {
  const reasons = [];
  if (documents < PILOT_THRESHOLDS.documents) reasons.push(`در حساب‌یار ${documents} سند ثبت شده؛ دست‌کم ${PILOT_THRESHOLDS.documents} لازم است.`);
  if (activeSeconds < PILOT_THRESHOLDS.activeSeconds) reasons.push(`زمان فعال در حساب‌یار ${Math.round(activeSeconds / 60)} دقیقه است؛ دست‌کم ${PILOT_THRESHOLDS.activeSeconds / 60} دقیقه لازم است.`);
  if (baseline.sessions < PILOT_THRESHOLDS.baselineSessions) reasons.push(`${baseline.sessions} نشست زمان‌سنجی پارسیان ثبت شده؛ دست‌کم ${PILOT_THRESHOLDS.baselineSessions} لازم است.`);
  if (baseline.documents < PILOT_THRESHOLDS.baselineDocuments) reasons.push(`در زمان‌سنجی پارسیان ${baseline.documents} سند ثبت شده؛ دست‌کم ${PILOT_THRESHOLDS.baselineDocuments} لازم است.`);
  const hesabyarSecondsPerDocument = documents >= PILOT_THRESHOLDS.documents && activeSeconds >= PILOT_THRESHOLDS.activeSeconds ? activeSeconds / documents : null;
  const baselineSecondsPerDocument = baseline.sessions >= PILOT_THRESHOLDS.baselineSessions && baseline.documents >= PILOT_THRESHOLDS.baselineDocuments
    ? baseline.secondsPerDocument : null;
  const sufficient = hesabyarSecondsPerDocument != null && baselineSecondsPerDocument != null;
  const savedPerDocument = sufficient ? baselineSecondsPerDocument - hesabyarSecondsPerDocument : null;
  // سندِ ماه، از آهنگ همین بازه؛ ساعت صرفه‌جویی ماه = سند ماه × صرفه‌جویی هر سند.
  const documentsPerMonth = days > 0 ? (documents / days) * 30 : null;
  return {
    sufficient,
    reasons: sufficient ? [] : reasons,
    hesabyarSecondsPerDocument,
    baselineSecondsPerDocument,
    savedSecondsPerDocument: savedPerDocument,
    savedPercent: sufficient && baselineSecondsPerDocument > 0 ? (savedPerDocument / baselineSecondsPerDocument) * 100 : null,
    documentsPerMonth,
    savedHoursPerMonth: sufficient && documentsPerMonth != null ? (documentsPerMonth * savedPerDocument) / 3600 : null,
  };
}

/** جمع چند پرونده: شمارش‌ها جمع می‌شوند، نسبت‌ها از جمع‌ها دوباره ساخته می‌شوند، نه میانگینِ نسبت‌ها. */
export function combinePilotMetrics(items = []) {
  const sum = (pick) => items.reduce((total, item) => total + Number(pick(item) || 0), 0);
  const documents = sum((item) => item.volume.documents);
  const captureTotal = sum((item) => item.volume.captureTotal);
  const captureReady = sum((item) => item.volume.captureReady);
  const corrections = sum((item) => item.quality.corrections);
  const returned = sum((item) => item.quality.returned);
  const aiAccepted = sum((item) => item.quality.aiAccepted);
  const aiRejected = sum((item) => item.quality.aiRejected);
  const resolveHours = items.map((item) => item.queue.medianResolveHours).filter((value) => value != null);
  return {
    volume: { documents, captureTotal, captureReady, invoices: sum((item) => item.volume.invoices), cheques: sum((item) => item.volume.cheques) },
    quality: {
      readyRate: ratio(captureReady, captureTotal), corrections, correctionRate: ratio(corrections, documents),
      returned, returnRate: ratio(returned, documents), aiAccepted, aiRejected, aiAcceptRate: ratio(aiAccepted, aiAccepted + aiRejected),
    },
    queue: {
      created: sum((item) => item.queue.created), resolved: sum((item) => item.queue.resolved), posted: sum((item) => item.queue.posted),
      rejected: sum((item) => item.queue.rejected), open: sum((item) => item.queue.open),
      // میانهٔ میانه‌ها دقیق نیست؛ برچسبش در رابط همین را می‌گوید.
      medianResolveHours: median(resolveHours),
    },
    delivery: {
      batches: sum((item) => item.delivery.batches), delivered: sum((item) => item.delivery.delivered), rows: sum((item) => item.delivery.rows),
      trialsPassed: sum((item) => item.delivery.trialsPassed), trialsFailed: sum((item) => item.delivery.trialsFailed),
    },
    time: { activeSeconds: sum((item) => item.time.activeSeconds) },
    baseline: summarizeBaselines(items.flatMap((item) => item.baseline.items)),
  };
}

/** تعریف هر شاخص؛ در صفحه، در خروجی اکسل و در ارائه همین متن می‌آید. */
export const PILOT_DEFINITIONS = Object.freeze([
  ['سند حساب‌یار', 'سند عادی که در بازه در حساب‌یار ساخته شده؛ سند واردشده از بکاپ پارسیان، معکوس، و سندی که سیستم از روی سند دیگر می‌سازد (خروج انبار فاکتور، استهلاک، شناسایی دوره‌ای، بستن سال، افتتاحیه) شمرده نمی‌شود.'],
  ['زمان فعال', 'زمانی که صفحهٔ حساب‌یار باز بوده و کاربر در ۹۰ ثانیهٔ اخیر با آن کار کرده؛ هر دقیقه حداکثر ۶۰ ثانیه و هر روز حداکثر ۱۴ ساعت. زمانِ باز ماندن بی‌کار شمرده نمی‌شود.'],
  ['زمان‌سنجی پارسیان', 'نشستی که حسابدار همان نوع کار را در پارسیان انجام داده و زمان‌سنج همین صفحه را شروع و متوقف کرده، با تعداد سندهایی که در همان نشست ثبت کرده.'],
  ['دقیقه برای هر سند', 'زمان فعال تقسیم بر تعداد سند. برای پارسیان: زمان نشست‌ها تقسیم بر سندهایشان.'],
  ['صرفه‌جویی', `فقط وقتی ساخته می‌شود که در حساب‌یار دست‌کم ${PILOT_THRESHOLDS.documents} سند و ${PILOT_THRESHOLDS.activeSeconds / 60} دقیقه کار فعال، و در پارسیان دست‌کم ${PILOT_THRESHOLDS.baselineSessions} نشست و ${PILOT_THRESHOLDS.baselineDocuments} سند ثبت شده باشد. ساعت صرفه‌جویی ماه = سند ماه (از آهنگ همین بازه) × صرفه‌جویی هر سند.`],
  ['ثبت آماده', 'ثبت گفتاری، متنی یا تصویری که بی‌نیاز به بازبینی آماده شد، تقسیم بر همهٔ ثبت‌ها — ثبتی که بعد حذف شد هم در مخرج می‌ماند.'],
  ['صف حسابدار', 'موردی که سیستم خودش ثبت نکرد و برای تصمیم حسابدار فرستاد؛ زمان رسیدگی از ورود به صف تا ثبت یا رد.'],
  ['اصلاح', 'سند معکوسی که برای یک سند ساخته‌شده در حساب‌یار زده شد، تقسیم بر سندها.'],
  ['برگشت از کنترل', 'سندی که کنترل‌کننده با دلیل برگشت زد، تقسیم بر سندها.'],
  ['تحویل به پارسیان', 'بستهٔ انتقالی که در بازه ساخته شد، و نتیجهٔ آزمون ورودش در پارسیان که حسابدار ثبت کرده.'],
]);
