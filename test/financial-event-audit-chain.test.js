// زنجیرهٔ hash دفتر رویداد صف حسابدار (`financial_event_audit`)؛ آمادگی انتشار، فاز ۲، ردیف ۱۱۴.
//
// دفتر کار (`audit_log`) از ۲۲ آبان ۱۴۰۵ زنجیره داشت، ولی ردّ ثبت، تأیید، رد و اصلاح هر
// مورد صف حسابدار در این جدول است و بی‌زنجیره بود: یک UPDATE روی فایل دیتابیس «چه کسی این
// سند را تأیید کرد» را بی‌ردپا عوض می‌کرد.
//
// خانواده: نوشتن از راه برنامه زنجیره می‌سازد؛ تغییر یک فیلد، حذف یک ردیف، و ردیفی که بیرون
// از این راه افزوده شده، هر کدام با جای شکستن دیده می‌شوند؛ ردیف‌های پیش از زنجیره «پیشین»اند؛
// بازیابی پشتیبان زنجیره را نمی‌شکند؛ هیچ فایل دیگری مستقیم در جدول نمی‌نویسد.
// دادهٔ آزمون ساختگی است.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { tempDatabase, removeTempDatabase } from './helpers/tempPath.js';
import { normalizeFinancialEvent } from '../shared/financialEvent.js';

const databasePath = tempDatabase('financial-event-audit-chain');
process.env.DATABASE_PATH = databasePath;
process.env.ADMIN_USERNAME = 'chain-owner';
process.env.ADMIN_PASSWORD = `a1${randomBytes(24).toString('base64url')}`;
const tag = `financial-event-audit-chain=${process.pid}`;
const database = await import(`../server/db.js?${tag}`);
const store = await import('../server/financialEventStore.js');
const { verifyFinancialEventAuditChain, writeAudit } = await import('../server/financialEvents/base.js');
database.ensureAdmin();
const owner = database.authenticateUser('chain-owner', process.env.ADMIN_PASSWORD);
const ledger = (name) => {
  const workspace = database.createWorkspace(owner.id, { name, profileType: 'business' });
  return (callback) => database.runInWorkspace(workspace.id, { role: 'owner', userId: owner.id }, callback);
};
const sql = () => database.activeWorkspaceDatabase();
test.after(() => removeTempDatabase(databasePath));

function queued(text, amount, key) {
  return store.recordFinancialEvent(sql(), normalizeFinancialEvent({ kind: 'review-placeholder', amount, amountReferenceOnly: true,
    occurredAt: '2026-10-21T08:00:00.000Z', source: 'text', evidence: text, utterance: text }),
  { sourceEventId: key, decision: { route: 'accountant-review', guardBlocked: true, reasons: ['سند این گفته با حسابدار است'] }, transcript: text, rawInput: text });
}

/** چند مورد صف با ردیف‌های دفتر رویداد؛ شناسهٔ ردیف‌های زنجیره‌دار به ترتیب. */
function seedQueue() {
  queued('سه میلیون تعمیر از صندوق دادیم', 3_000_000, 'chain-1');
  queued('یک میلیون کرایه دادیم', 1_000_000, 'chain-2');
  const event = queued('دو میلیون خرید کاغذ', 2_000_000, 'chain-3');
  writeAudit(sql(), event.id || event.event?.id || sql().prepare('SELECT id FROM financial_events ORDER BY rowid DESC LIMIT 1').get().id, 'accountant-reviewed', { note: 'دیده شد' }, owner.id);
  return sql().prepare('SELECT id FROM financial_event_audit WHERE chain_hash IS NOT NULL ORDER BY rowid').all().map((row) => row.id);
}

test('هیچ فایلی جز server/financialEvents/base.js مستقیم در financial_event_audit نمی‌نویسد', () => {
  const offenders = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith('.js') && path.replace(/\\/g, '/') !== 'server/financialEvents/base.js'
        && /(INSERT|REPLACE)\s+(OR\s+\w+\s+)?INTO\s+financial_event_audit/i.test(readFileSync(path, 'utf8'))) offenders.push(path);
    }
  };
  walk('server');
  assert.deepEqual(offenders, []);
});

test('نوشتن از راه برنامه زنجیرهٔ سالم می‌سازد', () => ledger('زنجیرهٔ سالم')(() => {
  const ids = seedQueue();
  assert.ok(ids.length >= 4, `ردیف‌های زنجیره: ${ids.length}`);
  const result = verifyFinancialEventAuditChain(sql());
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.checked, ids.length);
  assert.match(result.head, /^[0-9a-f]{64}$/);
}));

test('تغییر هر فیلد یک ردیف، با شناسهٔ همان ردیف دیده می‌شود', () => {
  for (const change of ["detail='{\"note\":\"دست‌کاری\"}'", "actor='someone-else'", "stage='rejected'", "created_at='2020-01-01 00:00:00'"]) {
    ledger(`دست‌کاری ${change.slice(0, 10)}`)(() => {
      const ids = seedQueue();
      const target = ids[1];
      sql().exec(`UPDATE financial_event_audit SET ${change} WHERE id='${target}'`);
      const result = verifyFinancialEventAuditChain(sql());
      assert.equal(result.ok, false, change);
      assert.equal(result.brokenAt, target, change);
      assert.equal(result.reason, 'hash-mismatch');
    });
  }
});

test('حذف یک ردیف و ردیف افزوده بیرون از برنامه دیده می‌شوند', () => {
  ledger('حذف ردیف')(() => {
    const ids = seedQueue();
    sql().exec(`DELETE FROM financial_event_audit WHERE id='${ids[1]}'`);
    const result = verifyFinancialEventAuditChain(sql());
    assert.equal(result.ok, false);
    assert.equal(result.brokenAt, ids[2], 'ردیف بعد از حذف‌شده نمی‌خواند');
  });
  ledger('ردیف افزوده')(() => {
    seedQueue();
    const eventId = sql().prepare('SELECT id FROM financial_events LIMIT 1').get().id;
    sql().prepare("INSERT INTO financial_event_audit (id,event_id,stage,actor,detail) VALUES ('sneaky',?,'approved','x','{}')").run(eventId);
    const result = verifyFinancialEventAuditChain(sql());
    assert.equal(result.ok, false);
    assert.equal(result.brokenAt, 'sneaky');
    assert.equal(result.reason, 'unchained-row');
  });
});

test('ردیف‌های پیش از زنجیره «پیشین»اند و زنجیرهٔ پس از آن‌ها سالم است', () => ledger('ردیف پیشین')(() => {
  queued('ردیف قدیمی', 500_000, 'legacy-1');
  // دفتری که پیش از این ستون ردیف داشته: hash ردیف‌های قدیمی خالی است.
  sql().exec('UPDATE financial_event_audit SET chain_hash=NULL');
  const legacy = sql().prepare('SELECT count(*) n FROM financial_event_audit').get().n;
  queued('ردیف تازه', 700_000, 'legacy-2');
  const result = verifyFinancialEventAuditChain(sql());
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.legacy, legacy);
  assert.ok(result.checked > 0);
}));

test('بازیابی پشتیبان زنجیره را نمی‌شکند و ردیف تازه پس از آن ادامهٔ همان زنجیره است', () => {
  let snapshot;
  ledger('پشتیبان مبدأ')(() => {
    seedQueue();
    assert.equal(verifyFinancialEventAuditChain(sql()).ok, true);
    snapshot = database.financialBackupSnapshot();
  });
  ledger('پشتیبان مقصد')(() => {
    queued('ردیفی که بازیابی پاکش می‌کند', 100_000, 'target-1');
    database.restoreFinancialSnapshot(snapshot);
    const restored = verifyFinancialEventAuditChain(sql());
    assert.equal(restored.ok, true, JSON.stringify(restored));
    queued('پس از بازیابی', 200_000, 'after-restore');
    const after = verifyFinancialEventAuditChain(sql());
    assert.equal(after.ok, true, JSON.stringify(after));
    assert.ok(after.checked > restored.checked, 'ردیف تازه به همان زنجیره پیوست');
    assert.equal(after.legacy, 0);
  });
});
