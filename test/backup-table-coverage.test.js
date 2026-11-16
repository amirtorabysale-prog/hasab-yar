// هر جدول دفتر یک تصمیم پشتیبان دارد: یا در پشتیبان است، یا با دلیل بیرون است.
//
// تمرین بازیابی (۲۵ آبان ۱۴۰۵) جدولی پیدا کرد که بی‌تصمیم مانده بود: `contact_repairs`
// (نشان ترمیم یک‌بارهٔ اشخاص). در پشتیبان نبود و بازیابی هم پاکش نمی‌کرد؛ پس پشتیبانِ
// پیش از ترمیم روی دفتری که نشان داشت بازیابی می‌شد و اشخاصش هرگز ترمیم نمی‌شدند.
// همین خانواده در ۱۱ آبان هم دیده شده بود (بایگانی پارسیان، تاریخچهٔ چک).
//
// خانواده: هر `CREATE TABLE` در server/؛ نشان ترمیم در پشتیبان تازه (می‌آید)، در پشتیبان
// قدیمی (نیست، پس نشان مقصد پاک و ترمیم دوباره اجرا می‌شود).
// منفی‌ها: جدول هم‌زمان در هر دو فهرست، و نام کهنه در فهرست بیرون‌ها.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tempDatabase, removeTempDatabase } from './helpers/tempPath.js';

const databasePath = tempDatabase('backup-coverage');
process.env.DATABASE_PATH = databasePath;
process.env.ADMIN_USERNAME = 'coverage-owner';
process.env.ADMIN_PASSWORD = 'x-strong-password-1234';

const database = await import(`../server/db.js?backup-coverage=${process.pid}`);
const { FINANCIAL_BACKUP_TABLES, EXTENDED_BACKUP_TABLES, BACKUP_EXCLUDED_TABLES } = await import('../server/db/backup.js');
database.ensureAdmin();
const owner = database.authenticateUser('coverage-owner', 'x-strong-password-1234');
const inWorkspace = (workspace, callback) => database.runInWorkspace(workspace.id, { role: 'owner', userId: owner.id }, callback);
const db = () => database.activeWorkspaceDatabase();
test.after(() => removeTempDatabase(databasePath));

function createdTables() {
  const root = fileURLToPath(new URL('../server/', import.meta.url));
  const tables = new Map();
  const walk = (folder) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('.js')) {
        for (const match of readFileSync(path, 'utf8').matchAll(/CREATE TABLE (?:IF NOT EXISTS )?["`]?([a-z][a-z_0-9]*)\s*\(/g)) tables.set(match[1], path);
      }
    }
  };
  walk(root);
  return tables;
}

test('هر جدولی که کد سرور می‌سازد یا در پشتیبان است یا با دلیل بیرون است', () => {
  const included = new Set([...FINANCIAL_BACKUP_TABLES, ...EXTENDED_BACKUP_TABLES]);
  const tables = createdTables();
  assert.ok(tables.size > 80, 'جست‌وجوی CREATE TABLE باید جدول‌ها را پیدا کند');
  const undecided = [...tables].filter(([table]) => !included.has(table) && !BACKUP_EXCLUDED_TABLES[table]).map(([table, path]) => `${table} (${path})`);
  assert.deepEqual(undecided, [], 'جدول تازه: به FINANCIAL/EXTENDED_BACKUP_TABLES اضافه کن یا با دلیل به BACKUP_EXCLUDED_TABLES');
});

test('منفی: هیچ جدولی هم در پشتیبان و هم بیرون نیست، و فهرست بیرون‌ها نام کهنه ندارد', () => {
  const included = new Set([...FINANCIAL_BACKUP_TABLES, ...EXTENDED_BACKUP_TABLES]);
  const tables = createdTables();
  assert.equal(included.size, FINANCIAL_BACKUP_TABLES.length + EXTENDED_BACKUP_TABLES.length, 'جدول تکراری در فهرست‌های پشتیبان');
  assert.deepEqual(Object.keys(BACKUP_EXCLUDED_TABLES).filter((table) => included.has(table)), []);
  assert.deepEqual(Object.keys(BACKUP_EXCLUDED_TABLES).filter((table) => !tables.has(table)), []);
  for (const [table, reason] of Object.entries(BACKUP_EXCLUDED_TABLES)) assert.ok(String(reason).length > 5, `دلیل بیرون بودن ${table}`);
});

test('نشان ترمیم اشخاص با پشتیبان می‌آید؛ پشتیبان قدیمیِ بی‌نشان، نشان مقصد را پاک می‌کند تا ترمیم دوباره اجرا شود', () => {
  const marker = () => db().prepare("SELECT COUNT(*) AS n FROM contact_repairs WHERE id='parsian-contact-kinds-v1'").get().n;
  const source = database.createWorkspace(owner.id, { name: 'دفتر مبدأ', profileType: 'business' });
  const target = database.createWorkspace(owner.id, { name: 'دفتر مقصد', profileType: 'business' });
  let snapshot;
  inWorkspace(source, () => {
    assert.equal(marker(), 1, 'دفتر تازه هنگام باز شدن ترمیم را یک بار اجرا کرده است');
    snapshot = database.financialBackupSnapshot();
    assert.equal(snapshot.tables.contact_repairs.length, 1);
  });
  inWorkspace(target, () => {
    database.restoreFinancialSnapshot(snapshot);
    assert.equal(marker(), 1, 'نشان پشتیبان در مقصد است');
    const old = structuredClone(snapshot);
    delete old.tables.contact_repairs;
    delete old.schemas.contact_repairs;
    database.restoreFinancialSnapshot(old);
    assert.equal(marker(), 0, 'پشتیبان پیش از ترمیم: نشان مقصد نباید بماند');
  });
});
