// migration از دیتابیس نسخهٔ قدیمی، و رفتار بالا آمدن سرور وقتی migration می‌شکند.
//
// پایه: `test/fixtures/schema-1405-07-22/` — schema و دادهٔ ساختگیِ دیتابیسی که کد commit
// 1441d8a (۲۲ مهر ۱۴۰۵) ساخته است: پایگاه کنترل با یک مالک، و یک دفتر با سه تراکنش و
// سندهایشان. هیچ دادهٔ واقعی مشتری در آن نیست. برای پایهٔ تازه همان اسکریپت را روی
// commit دلخواه اجرا کن و پوشهٔ تازه‌ای کنار این بگذار؛ پایه‌های قدیمی نمی‌روند.
//
// خانواده:
//  - ارتقا: پایگاه کنترل و دفتر قدیمی با کد امروز باز می‌شوند، هر جدول و ستونی که دفتر تازه
//    دارد را می‌گیرند، داده سر جایش می‌ماند و سندها تراز می‌مانند؛ اجرای دوباره چیزی عوض نمی‌کند.
//  - رمز: رمز ساخته‌شده با هزینهٔ قدیمی (N=2^14) پذیرفته و در همان ورود با هزینهٔ تازه دوباره هش می‌شود.
//  - بالا آمدن: دیتابیس دفتر خراب = فرایند با کد ۱ بیرون می‌رود و پورت باز نمی‌شود.
//  - عکس پیش از migration: فقط وقتی نسخه عوض شده، نه دوباره برای همان نسخه پس از شکست،
//    و دو نسخهٔ آخر نگه داشته می‌شوند.

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tempDatabase, removeTempDatabase } from './helpers/tempPath.js';
import { markMigrated, takeMigrationSnapshot } from '../server/migrationSnapshot.js';

const fixture = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'schema-1405-07-22');
const workspaceId = readFileSync(join(fixture, 'workspace-id.txt'), 'utf8').trim();

function load(file, sqlFile) {
  mkdirSync(dirname(file), { recursive: true });
  const database = new DatabaseSync(file);
  database.exec('PRAGMA foreign_keys = OFF;');
  database.exec(readFileSync(sqlFile, 'utf8'));
  database.close();
}

function columns(database) {
  const tables = database.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((row) => row.name);
  return Object.fromEntries(tables.map((name) => [name, new Set(database.prepare(`PRAGMA table_info("${name}")`).all().map((row) => row.name))]));
}

const databasePath = tempDatabase('migration-upgrade');
load(databasePath, join(fixture, 'control.sql'));
load(join(dirname(databasePath), 'workspaces', `${workspaceId}.sqlite`), join(fixture, 'workspace.sql'));
process.env.DATABASE_PATH = databasePath;
process.env.ADMIN_USERNAME = 'baseline-owner';
process.env.ADMIN_PASSWORD = 'baseline-strong-password-4417';
process.env.MIGRATION_SNAPSHOTS = 'off';
const db = await import(`../server/db.js?migration-upgrade=${process.pid}`);

test.after(() => { db.closeWorkspaceDatabases(); removeTempDatabase(databasePath); });

test('دفتر مهرماه با کد امروز: همهٔ جدول‌ها و ستون‌های دفتر تازه، داده و تراز سر جایش', () => {
  const upgraded = db.workspaceDatabase(workspaceId);
  const owner = db.authenticateUser('baseline-owner', 'baseline-strong-password-4417');
  const fresh = db.createWorkspace(owner.id, { name: 'دفتر تازهٔ مقایسه', profileType: 'business' });
  const expected = columns(db.workspaceDatabase(fresh.id));
  const actual = columns(upgraded);
  const missing = [];
  // `users` در فایل دفتر فقط رونوشت تاریخی schema کنترل است و هرگز خوانده نمی‌شود؛ ستون‌های
  // تازهٔ آن (مثل password_kdf) فقط در پایگاه کنترل لازم‌اند.
  delete expected.users;
  for (const table of db.SYSTEM_ONLY_TABLES) assert.equal(expected[table], undefined, `${table} در فایل دفتر ساخته نمی‌شود`);
  for (const [table, names] of Object.entries(expected)) {
    if (!actual[table]) { missing.push(table); continue; }
    for (const name of names) if (!actual[table].has(name)) missing.push(`${table}.${name}`);
  }
  assert.deepEqual(missing, [], 'دفتر قدیمی هر چه دفتر تازه دارد را دارد');
  assert.equal(upgraded.prepare("SELECT COUNT(*) AS count FROM transactions WHERE raw_text='دادهٔ ساختگی پایه'").get().count, 3);
  const balance = upgraded.prepare('SELECT COALESCE(SUM(debit),0) AS debit, COALESCE(SUM(credit),0) AS credit FROM journal_lines').get();
  assert.ok(balance.debit > 0);
  assert.equal(balance.debit, balance.credit, 'سندها تراز');
});

test('اجرای دوبارهٔ migration روی دفتر ارتقایافته چیزی عوض نمی‌کند', () => {
  const before = db.workspaceDatabase(workspaceId).prepare("SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all();
  const rows = db.workspaceDatabase(workspaceId).prepare('SELECT COUNT(*) AS count FROM journal_lines').get().count;
  db.closeWorkspaceDatabases();
  const again = db.workspaceDatabase(workspaceId);
  assert.deepEqual(again.prepare("SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all(), before);
  assert.equal(again.prepare('SELECT COUNT(*) AS count FROM journal_lines').get().count, rows, 'سند تازه‌ای ساخته نشد');
});

test('رمز قدیمی پذیرفته و در همان ورود با هزینهٔ تازه دوباره هش می‌شود', () => {
  const kdfOf = () => db.controlDb.prepare("SELECT password_kdf AS kdf, password_hash AS hash FROM users WHERE username='baseline-owner'").get();
  // آزمون اول وارد شده؛ برای دیدن مسیر ارتقا، همان رمز را با هزینهٔ قدیمی برمی‌گردانیم.
  const salt = 'aa'.repeat(24);
  db.controlDb.prepare("UPDATE users SET password_kdf='scrypt-n14',password_salt=?,password_hash=? WHERE username='baseline-owner'")
    .run(salt, db.hashPassword('baseline-strong-password-4417', salt, 'scrypt-n14'));
  const oldHash = kdfOf().hash;
  assert.equal(db.authenticateUser('baseline-owner', 'wrong-password-1234'), null);
  assert.equal(kdfOf().kdf, 'scrypt-n14', 'رمز غلط چیزی را دوباره هش نمی‌کند');
  const user = db.authenticateUser('baseline-owner', 'baseline-strong-password-4417');
  assert.equal(user.rehashed, true);
  assert.equal(kdfOf().kdf, 'scrypt-n15');
  assert.notEqual(kdfOf().hash, oldHash);
  const again = db.authenticateUser('baseline-owner', 'baseline-strong-password-4417');
  assert.equal(again.username, 'baseline-owner');
  assert.equal(again.rehashed, undefined);
});

test('عکس پیش از migration: فقط برای نسخهٔ تازه، نه دوباره پس از شکست، و دو نسخهٔ آخر', () => {
  const root = tempDatabase('migration-snapshot');
  load(root, join(fixture, 'control.sql'));
  load(join(dirname(root), 'workspaces', `${workspaceId}.sqlite`), join(fixture, 'workspace.sql'));
  const environment = (sha) => ({ DATABASE_PATH: root, RAILWAY_GIT_COMMIT_SHA: sha });
  const snapshots = join(dirname(root), 'migration-snapshots');
  try {
    assert.equal(takeMigrationSnapshot({ environment: { DATABASE_PATH: root } }).reason, 'no-release');
    const first = takeMigrationSnapshot({ environment: environment('a'.repeat(40)), now: new Date('2026-11-13T08:00:00Z') });
    assert.equal(first.taken, true);
    assert.equal(first.files, 2);
    const copy = new DatabaseSync(join(first.folder, 'workspaces', `${workspaceId}.sqlite`));
    assert.equal(copy.prepare('SELECT COUNT(*) AS count FROM transactions').get().count, 3, 'کپی کامل');
    copy.close();
    // migration همین نسخه شکست و سرور دوباره بالا آمد: کپیِ سالمِ پیش از شکست دست نمی‌خورد.
    assert.equal(takeMigrationSnapshot({ environment: environment('a'.repeat(40)) }).reason, 'already-taken');
    markMigrated({ environment: environment('a'.repeat(40)) });
    assert.equal(takeMigrationSnapshot({ environment: environment('a'.repeat(40)) }).reason, 'same-release');
    takeMigrationSnapshot({ environment: environment('b'.repeat(40)), now: new Date('2026-11-13T09:00:00Z') });
    takeMigrationSnapshot({ environment: environment('c'.repeat(40)), now: new Date('2026-11-13T10:00:00Z') });
    const kept = readdirSync(snapshots, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
    assert.equal(kept.length, 2);
    assert.ok(kept[0].endsWith('b'.repeat(12)) && kept[1].endsWith('c'.repeat(12)));
    assert.equal(takeMigrationSnapshot({ environment: { ...environment('d'.repeat(40)), MIGRATION_SNAPSHOTS: 'off' } }).reason, 'disabled');
  } finally {
    removeTempDatabase(root);
  }
});

test('از راه فرایند: دیتابیس دفتر خراب = سرور با کد ۱ بیرون می‌رود و پورت باز نمی‌شود', async () => {
  const root = tempDatabase('migration-boot-failure');
  load(root, join(fixture, 'control.sql'));
  const broken = join(dirname(root), 'workspaces', `${workspaceId}.sqlite`);
  mkdirSync(dirname(broken), { recursive: true });
  writeFileSync(broken, Buffer.from('this is not a sqlite database at all, just bytes '.repeat(200)));
  try {
    const child = spawn(process.execPath, ['server/index.js'], {
      env: { ...process.env, PORT: '0', NODE_ENV: 'test', DATABASE_PATH: root, ADMIN_USERNAME: 'baseline-owner', ADMIN_PASSWORD: 'baseline-strong-password-4417', MIGRATION_SNAPSHOTS: 'off' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.stderr.on('data', (chunk) => { output += chunk; });
    const code = await new Promise((resolve) => {
      const timer = setTimeout(() => { child.kill(); resolve('timeout'); }, 30_000);
      child.on('exit', (exitCode) => { clearTimeout(timer); resolve(exitCode); });
    });
    assert.equal(code, 1, output);
    assert.doesNotMatch(output, /listening on port/);
    assert.match(output, /"event":"boot-aborted"/);
    assert.match(output, new RegExp(workspaceId));
    assert.ok(existsSync(broken), 'فایل خراب پاک نمی‌شود؛ برای بررسی می‌ماند');
  } finally {
    removeTempDatabase(root);
  }
});
