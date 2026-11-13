// کاربر انجام‌دهنده در هر ردیف دفتر کار (`audit_log.actor_id`).
//
// خانواده: هر نویسندهٔ دفتر کار — `audit()` عمومی، نام و بایگانی دفتر، بازیابی پشتیبان،
// ادغام شخص، ورود اطلاعات تکمیلی پارسیان — از یک راه (`server/auditLog.js`) می‌نویسد.
// منفی: کار زمان‌بندی‌شدهٔ سرور بی‌کاربر `NULL` می‌ماند، و هیچ فایل دیگری مستقیم در جدول نمی‌نویسد.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { removeTempDatabase, tempDatabase } from './helpers/tempPath.js';
import { appendRestoredAudit, writeAudit, ensureAuditActorColumn, verifyAuditChain } from '../server/auditLog.js';

const databasePath = tempDatabase('audit-actor');
process.env.DATABASE_PATH = databasePath;
process.env.ADMIN_USERNAME = 'actor-owner';
process.env.ADMIN_PASSWORD = 'Dafter-Kar-Strong-5521';
const db = await import(`../server/db.js?audit-actor=${process.pid}`);
db.ensureAdmin();
const owner = db.authenticateUser('actor-owner', 'Dafter-Kar-Strong-5521');
test.after(() => { db.closeWorkspaceDatabases(); removeTempDatabase(databasePath); });

const actorOf = (database, action) => database.prepare('SELECT actor_id AS actor FROM audit_log WHERE action=? ORDER BY rowid DESC LIMIT 1').get(action)?.actor;

test('هیچ فایلی جز server/auditLog.js مستقیم در audit_log نمی‌نویسد', () => {
  const offenders = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith('.js') && path.replace(/\\/g, '/') !== 'server/auditLog.js' && /INTO\s+audit_log/i.test(readFileSync(path, 'utf8'))) offenders.push(path);
    }
  };
  walk('server');
  assert.deepEqual(offenders, []);
});

test('audit() در درخواست: کاربر همان درخواست', () => {
  const workspace = db.createWorkspace(owner.id, { name: 'دفتر آزمون کاربر' });
  db.runInWorkspace(workspace.id, { role: 'owner', userId: owner.id }, () => db.audit('update', 'setting', 'x', { a: 1 }));
  assert.equal(actorOf(db.workspaceDatabase(workspace.id), 'update'), owner.id);
});

test('نام و بایگانی دفتر: کاربر در فایل خود دفتر هدف', () => {
  const workspace = db.createWorkspace(owner.id, { name: 'دفتر نام‌گذاری' });
  db.runInWorkspace('primary', { role: 'owner', userId: owner.id }, () => db.renameWorkspace(owner.id, workspace.id, 'دفتر نام تازه'));
  assert.equal(actorOf(db.workspaceDatabase(workspace.id), 'rename'), owner.id);
  assert.equal(actorOf(db.controlDb, 'rename'), undefined, 'نه در دفتر اصلی');
});

test('بی زمینهٔ درخواست (کار زمان‌بندی‌شده): کاربر خالی، نه حدس', () => {
  db.audit('scheduled', 'job', 'recurring', {});
  assert.equal(actorOf(db.controlDb, 'scheduled'), null);
});

function chainBook() {
  const database = new DatabaseSync(':memory:');
  database.exec("CREATE TABLE audit_log (id TEXT PRIMARY KEY, action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, payload TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)");
  database.exec("INSERT INTO audit_log (id,action,entity_type,entity_id) VALUES ('legacy-1','old','x','1')");
  ensureAuditActorColumn(database);
  for (let index = 0; index < 5; index += 1) writeAudit(database, { action: `step-${index}`, entityType: 'journal', entityId: String(index), payload: { amount: index * 1000 }, actorId: 'u1' });
  return database;
}
const rowIds = (database) => database.prepare("SELECT id FROM audit_log WHERE chain_hash IS NOT NULL ORDER BY rowid").all().map((row) => row.id);

test('زنجیرهٔ دفتر کار: سالم، با ردیف پیشین بی‌hash پیش از شروع', () => {
  const result = verifyAuditChain(chainBook());
  assert.equal(result.ok, true);
  assert.equal(result.checked, 5);
  assert.equal(result.legacy, 1);
  assert.match(result.head, /^[0-9a-f]{64}$/);
});

test('زنجیرهٔ دفتر کار: تغییر payload، کاربر یا زمان یک ردیف دیده می‌شود', () => {
  for (const change of ["payload='{\"amount\":1}'", "actor_id='someone-else'", "created_at='2020-01-01 00:00:00'", "action='other'"]) {
    const database = chainBook();
    const target = rowIds(database)[2];
    database.exec(`UPDATE audit_log SET ${change} WHERE id='${target}'`);
    const result = verifyAuditChain(database);
    assert.equal(result.ok, false, change);
    assert.equal(result.brokenAt, target, change);
  }
});

test('زنجیرهٔ دفتر کار: حذف ردیف میانی و افزودن ردیف بیرون از راه دیده می‌شود؛ حذف ته زنجیره فقط با سر ثبت‌شده', () => {
  const removed = chainBook();
  const ids = rowIds(removed);
  removed.exec(`DELETE FROM audit_log WHERE id='${ids[1]}'`);
  assert.equal(verifyAuditChain(removed).brokenAt, ids[2]);
  const injected = chainBook();
  injected.exec("INSERT INTO audit_log (id,action,entity_type,entity_id) VALUES ('sneaky','approve','journal','9')");
  assert.equal(verifyAuditChain(injected).reason, 'unchained-row');
  const truncated = chainBook();
  const headBefore = verifyAuditChain(truncated).head;
  truncated.exec(`DELETE FROM audit_log WHERE id='${rowIds(truncated).at(-1)}'`);
  const after = verifyAuditChain(truncated);
  assert.equal(after.ok, true, 'زنجیرهٔ کوتاه‌شده به‌تنهایی سالم دیده می‌شود');
  assert.notEqual(after.head, headBefore, 'ولی سرش با سرِ ثبت‌شده در لاگ نمی‌خواند');
});

test('ردیف‌های بازیابی‌شده در انتهای زنجیره می‌نشینند و زنجیره سالم می‌ماند؛ تکراری نادیده', () => {
  const database = chainBook();
  const existing = database.prepare('SELECT * FROM audit_log WHERE chain_hash IS NOT NULL LIMIT 1').get();
  assert.equal(appendRestoredAudit(database, existing), false);
  assert.equal(appendRestoredAudit(database, { id: 'from-backup-1', action: 'import', entity_type: 'parsian', entity_id: 'x', payload: '{"rows":3}', created_at: '2026-10-01 08:00:00' }), true);
  const result = verifyAuditChain(database);
  assert.equal(result.ok, true);
  assert.equal(result.checked, 6);
});

test('کاربر صریح بر زمینه مقدم است؛ دیتابیس بی ستون همان لحظه ستون می‌گیرد', () => {
  const database = new DatabaseSync(':memory:');
  database.exec("CREATE TABLE audit_log (id TEXT PRIMARY KEY, action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, payload TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)");
  database.exec("INSERT INTO audit_log (id,action,entity_type,entity_id) VALUES ('old','legacy','x','1')");
  ensureAuditActorColumn(database);
  ensureAuditActorColumn(database);
  writeAudit(database, { action: 'merge', entityType: 'contact', entityId: 'c1', actorId: 'u-explicit' });
  assert.equal(actorOf(database, 'merge'), 'u-explicit');
  assert.equal(actorOf(database, 'legacy'), null, 'ردیف قدیمی دست نخورد');
});
