// بخش‌های سایت که مدیر سامانه موقتاً خاموش می‌کند.
//
// خاموش‌کردن یعنی «از منو و نشانی کاربران بیرون»، نه پاک‌کردن: صفحه، داده و مسیرهای
// سرور سر جایشان می‌مانند و با روشن‌کردن دوباره همه‌چیز همان است که بود. مسیرهای API
// عمداً بسته نمی‌شوند: یک صفحه از API بخش‌های دیگر هم می‌خواند و بستنشان صفحهٔ
// روشنِ دیگری را می‌شکست. این ابزار برای گیج‌نشدن کاربر است، نه مرز امنیتی؛ مرز
// امنیتی همان نقش و تجربه است (server/access.js، shared/experience.js).
//
// مدیر سامانه همیشه همهٔ بخش‌ها را می‌بیند تا بتواند پیش از روشن‌کردن آزمایششان کند.

import { BUSINESS_ONLY_SCREENS, EXPERIENCES, SCREENS } from '../shared/experience.js';

// بی‌این دو، کاربر جایی برای رفتن ندارد و راه برگشتی نمی‌ماند.
export const LOCKED_SECTIONS = Object.freeze(['today', 'settings']);

export function ensureSiteSectionSchema(database) {
  database.exec(`CREATE TABLE IF NOT EXISTS site_sections (
    screen_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
    updated_by TEXT,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
}

/** شناسه‌های بخش‌های خاموش. */
export function disabledSections(database) {
  ensureSiteSectionSchema(database);
  return new Set(database.prepare('SELECT screen_id AS id FROM site_sections WHERE enabled=0').all().map((row) => row.id));
}

/** فهرست صفحه‌های کاربر، بی‌بخش‌های خاموش؛ مدیر سامانه همه را می‌بیند. */
export function applySiteSections(screens, disabled, { isSystemAdmin = false } = {}) {
  if (isSystemAdmin || !disabled?.size) return screens;
  return screens.filter((screen) => LOCKED_SECTIONS.includes(screen.id) || !disabled.has(screen.id));
}

const ROLE_TEXT = { viewer: 'همه', accountant: 'حسابدار به بالا', manager: 'مدیر و مالک', owner: 'فقط مالک' };

/** همهٔ بخش‌های قابل‌مدیریت با وضعیت و این‌که اصلاً چه کسی می‌بیندشان. */
export function listSiteSections(database) {
  const disabled = disabledSections(database);
  const stamps = new Map(database.prepare('SELECT screen_id AS id,updated_at AS updatedAt FROM site_sections').all().map((row) => [row.id, row.updatedAt]));
  return SCREENS.filter((screen) => !screen.hidden).map((screen) => ({
    id: screen.id,
    label: screen.label,
    enabled: !disabled.has(screen.id),
    locked: LOCKED_SECTIONS.includes(screen.id),
    audience: [
      screen.experiences.includes(EXPERIENCES.SIMPLE) ? (screen.experiences.includes(EXPERIENCES.PROFESSIONAL) ? 'هر دو محیط' : 'فقط محیط ساده') : 'فقط محیط حرفه‌ای',
      ROLE_TEXT[screen.minimumRole] || screen.minimumRole,
      ...(BUSINESS_ONLY_SCREENS.includes(screen.id) ? ['فقط دفتر کسب‌وکار'] : []),
    ].join(' · '),
    updatedAt: stamps.get(screen.id) || null,
  }));
}

export function setSiteSection(database, id, enabled, { updatedBy = null, now = new Date() } = {}) {
  ensureSiteSectionSchema(database);
  const screen = SCREENS.find((item) => item.id === String(id || '') && !item.hidden);
  if (!screen) throw Object.assign(new Error('این بخش پیدا نشد.'), { code: 'NOT_FOUND', status: 404 });
  if (LOCKED_SECTIONS.includes(screen.id)) throw Object.assign(new Error(`«${screen.label}» خاموش‌شدنی نیست؛ بی‌آن کاربر جایی برای رفتن ندارد.`), { code: 'SECTION_LOCKED', status: 400 });
  if (typeof enabled !== 'boolean') throw Object.assign(new Error('وضعیت بخش باید روشن یا خاموش باشد.'), { code: 'INVALID_INPUT', status: 400 });
  database.prepare(`INSERT INTO site_sections (screen_id,enabled,updated_by,updated_at) VALUES (?,?,?,?)
    ON CONFLICT(screen_id) DO UPDATE SET enabled=excluded.enabled,updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
    .run(screen.id, enabled ? 1 : 0, updatedBy, now.toISOString());
  return listSiteSections(database).find((item) => item.id === screen.id);
}
