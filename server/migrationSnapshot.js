/**
 * عکس پیش از migration.
 *
 * schema حساب‌یار با توابع `ensure*` و `migrate*` در لحظهٔ بالا آمدن سرور تکمیل
 * می‌شود. این گام‌ها هرکدام تراکنش خودشان را دارند، پس نمی‌شود همه را در یک تراکنش
 * پیچید؛ اگر گام پنجم بشکند، چهار گام اول مانده‌اند. راه برگشت مطمئن این است که
 * پیش از اولین گامِ هر نسخهٔ تازه، از هر دیتابیس یک کپی سالم گرفته شود.
 *
 * این فایل باید پیش از لایهٔ داده import شود (اولین import در `server/index.js`)،
 * چون migration دیتابیس کنترل همان لحظهٔ import `server/db/core.js` اجرا می‌شود.
 * به همین دلیل خودش هیچ چیزی از لایهٔ داده import نمی‌کند.
 *
 * - فقط وقتی نسخه (SHA) عوض شده عکس می‌گیرد؛ راه‌اندازی دوبارهٔ همان نسخه نه.
 * - `VACUUM INTO` کپی سازگار می‌سازد حتی با WAL باز.
 * - دو نسخهٔ آخر نگه داشته می‌شود. کپی‌ها مثل خود دیتابیس روی همان volume‌اند، نه
 *   بیرون؛ دسترسی به آن‌ها همان دسترسی به دیتابیس اصلی است.
 * - `MIGRATION_SNAPSHOTS=off` خاموشش می‌کند (آزمون‌ها، اسکریپت‌ها).
 */
import { DatabaseSync } from 'node:sqlite';
import { dirname, join, resolve } from 'node:path';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { releaseIdentity } from './release.js';

const KEEP = 2;

export function snapshotPaths(environment = process.env) {
  const databasePath = resolve(environment.DATABASE_PATH || './data/hesab-yar.sqlite');
  const root = resolve(dirname(databasePath), 'migration-snapshots');
  return { databasePath, workspaces: resolve(dirname(databasePath), 'workspaces'), root, marker: join(root, 'last-migrated-release.txt') };
}

function databaseFiles(paths) {
  const files = [];
  if (existsSync(paths.databasePath)) files.push({ source: paths.databasePath, name: 'hesab-yar.sqlite' });
  if (existsSync(paths.workspaces)) {
    for (const entry of readdirSync(paths.workspaces)) {
      if (/^[A-Za-z0-9_-]+\.sqlite$/.test(entry)) files.push({ source: join(paths.workspaces, entry), name: `workspaces/${entry}` });
    }
  }
  return files;
}

const sqlString = (value) => `'${String(value).replace(/'/g, "''")}'`;

export function takeMigrationSnapshot({ environment = process.env, now = new Date() } = {}) {
  if (String(environment.MIGRATION_SNAPSHOTS || '').toLowerCase() === 'off') return { taken: false, reason: 'disabled' };
  const paths = snapshotPaths(environment);
  const release = releaseIdentity(environment).sha;
  // بی‌SHA (اجرای محلی، آزمون) نسخه‌ای برای مقایسه نیست و هر راه‌اندازی عکس می‌گرفت.
  if (release === 'unknown') return { taken: false, reason: 'no-release' };
  const previous = existsSync(paths.marker) ? readFileSync(paths.marker, 'utf8').trim() : '';
  if (previous === release) return { taken: false, reason: 'same-release', release };
  // migration همین نسخه قبلاً شکسته و سرور دوباره بالا می‌آید: عکسِ پیش از همان
  // شکست تنها کپی سالم است. عکس تازه از دیتابیسِ نیمه‌کاره نه آن را جایگزین می‌کند و
  // نه با پاک‌سازی دوتایی کنارش می‌گذارد.
  const tag = release.slice(0, 12);
  if (existsSync(paths.root) && readdirSync(paths.root).some((name) => name.endsWith(`-${tag}`))) return { taken: false, reason: 'already-taken', release };
  const files = databaseFiles(paths);
  if (!files.length) return { taken: false, reason: 'no-database', release };
  const folder = join(paths.root, `${now.toISOString().replace(/[:.]/g, '-')}-${tag}`);
  mkdirSync(join(folder, 'workspaces'), { recursive: true });
  for (const file of files) {
    const connection = new DatabaseSync(file.source);
    try { connection.exec(`VACUUM INTO ${sqlString(join(folder, file.name))}`); } finally { connection.close(); }
  }
  writeFileSync(join(folder, 'release.txt'), `${release}\nfrom ${previous || 'unknown'}\n`);
  // قدیمی‌ترها پاک می‌شوند؛ نام پوشه با زمان شروع می‌شود، پس ترتیب الفبایی همان ترتیب زمانی است.
  const folders = readdirSync(paths.root, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  for (const old of folders.slice(0, Math.max(0, folders.length - KEEP))) rmSync(join(paths.root, old), { recursive: true, force: true });
  return { taken: true, folder, files: files.length, release };
}

/** پس از migration موفق همهٔ دیتابیس‌ها؛ تا آن لحظه هر راه‌اندازی دوباره عکس تازه نمی‌گیرد ولی نشانه هم نمی‌خورد. */
export function markMigrated({ environment = process.env } = {}) {
  const paths = snapshotPaths(environment);
  const release = releaseIdentity(environment).sha;
  if (release === 'unknown') return;
  mkdirSync(paths.root, { recursive: true });
  writeFileSync(paths.marker, release);
}

// اجرا در لحظهٔ import، پیش از لایهٔ داده.
export const bootSnapshot = (() => {
  try { return takeMigrationSnapshot(); }
  catch (error) {
    // نبودن عکس دلیل بالا نیامدن نیست؛ ولی باید در لاگ دیده شود.
    console.error(JSON.stringify({ level: 'error', event: 'migration-snapshot-failed', message: String(error?.message || error).slice(0, 300) }));
    return { taken: false, reason: 'failed' };
  }
})();
