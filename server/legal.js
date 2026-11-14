/**
 * پذیرش نسخه‌دار شرایط استفاده.
 *
 * هر پذیرش یک ردیف است: چه کسی، کدام نسخه، کی، و اثرانگشت شبکه. ردیف‌ها هرگز
 * به‌روز یا پاک نمی‌شوند؛ نسخهٔ تازه ردیف تازه می‌سازد. تا وقتی متن منتشر نشده
 * (`shared/legal.js`: `published: false`) هیچ پذیرشی خواسته یا ثبت نمی‌شود و دروازه بسته نیست.
 */
import { LEGAL, legalReadiness } from '../shared/legal.js';

export function ensureLegalSchema(database) {
  database.exec(`CREATE TABLE IF NOT EXISTS legal_acceptances (
    user_id TEXT NOT NULL,
    version TEXT NOT NULL,
    accepted_at TEXT NOT NULL,
    network TEXT,
    PRIMARY KEY (user_id, version)
  );`);
}

/**
 * متن جاری. در production همیشه همان `shared/legal.js` است.
 * فقط در آزمون (`NODE_ENV=test` و `LEGAL_TEST_PUBLISH=1`) یک نسخهٔ منتشرشدهٔ ساختگی برمی‌گرداند
 * تا دروازهٔ پذیرش از راه HTTP آزموده شود؛ در production این شاخه هرگز اجرا نمی‌شود.
 */
export function currentLegal(environment = process.env) {
  if (environment.NODE_ENV === 'test' && environment.LEGAL_TEST_PUBLISH === '1') {
    return {
      ...LEGAL, published: true, version: environment.LEGAL_TEST_VERSION || 'test-1',
      business: { ...LEGAL.business, legalName: 'شرکت آزمون', supportEmail: 'support@example.test' },
      sections: LEGAL.sections.map((section) => ({ ...section, needsLegalReview: false })),
    };
  }
  return LEGAL;
}

/** متن منتشرشده فقط وقتی معتبر است که چیزی جلوی انتشارش را نگرفته باشد. */
export function legalIsLive(legal = LEGAL) {
  return Boolean(legal.published) && legalReadiness(legal).length === 0;
}

export function acceptanceStatus(database, userId, legal = LEGAL) {
  const live = legalIsLive(legal);
  const row = database.prepare('SELECT accepted_at AS acceptedAt FROM legal_acceptances WHERE user_id=? AND version=?').get(userId, legal.version);
  return { version: legal.version, published: live, accepted: Boolean(row), acceptedAt: row?.acceptedAt || null, required: live && !row };
}

export function recordAcceptance(database, userId, version, { network = null, legal = LEGAL } = {}, now = new Date()) {
  if (!legalIsLive(legal)) throw Object.assign(new Error('شرایط استفاده هنوز منتشر نشده است.'), { code: 'TERMS_NOT_PUBLISHED', status: 409 });
  if (String(version || '') !== legal.version) {
    throw Object.assign(new Error('نسخهٔ شرایط عوض شده است؛ صفحه را تازه کن و نسخهٔ تازه را بخوان.'), { code: 'TERMS_VERSION_MISMATCH', status: 409 });
  }
  database.prepare('INSERT OR IGNORE INTO legal_acceptances (user_id,version,accepted_at,network) VALUES (?,?,?,?)')
    .run(userId, legal.version, now.toISOString(), network ? String(network).slice(0, 16) : null);
  return acceptanceStatus(database, userId, legal);
}

export function listAcceptances(database, userId) {
  return database.prepare('SELECT version,accepted_at AS acceptedAt FROM legal_acceptances WHERE user_id=? ORDER BY accepted_at').all(userId);
}

/** مسیرهایی که پیش از پذیرش هم باز می‌مانند: خواندن و پذیرفتن خود شرایط، خروج، و دادهٔ خود کاربر. */
const OPEN_BEFORE_ACCEPTANCE = [/^\/legal(\/|$)/, /^\/auth\//, /^\/account\//, /^\/workspaces$/];
export const openBeforeAcceptance = (path) => OPEN_BEFORE_ACCEPTANCE.some((pattern) => pattern.test(path));
