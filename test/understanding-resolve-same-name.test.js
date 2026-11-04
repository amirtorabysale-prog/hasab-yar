import test from 'node:test';
import assert from 'node:assert/strict';
import { tempDatabase } from './helpers/tempPath.js';

/**
 * فهم رویداد: نامی که دو طرف حساب با همان نام کانونی دارد، یکتا نیست.
 *
 * آزمون زندهٔ ۱۲ آبان ۱۴۰۵ (A007): ثبتِ غلطِ قبلی «زرلیف آریا»ی تکراری ساخته بود و طرف
 * اصلی «شرکت محترم زرليف آريا» طلب باز داشت. تطبیقِ دقیق تکراری را برگزید و دریافت
 * درآمد شد. نام‌ها ساختگی‌اند.
 */
process.env.DATABASE_PATH = tempDatabase('resolve-same-name');
const { db } = await import('../server/db/core.js');
const { ensureCounterpartyIdentitySchema } = await import('../server/counterparties.js');
const { resolveUnderstanding } = await import('../server/understandingResolve.js');

const add = (id, name, createdAt) => db.prepare('INSERT INTO contacts (id,name,created_at) VALUES (?,?,?)').run(id, name, createdAt);
const resolve = (name) => resolveUnderstanding({ counterparties: [{ id: 'c1', name }], movements: [] }).counterparties.c1;

add('k-original', 'شرکت محترم زرین‌کار آریا', '2026-01-01 00:00:00');
add('k-duplicate', 'زرین‌کار آریا', '2026-11-03 00:00:00');
add('k-alone', 'نوین پخش', '2026-01-01 00:00:00');
ensureCounterpartyIdentitySchema(db);

test('هم‌نامِ دقیق با هم‌نامِ کانونیِ دیگر: «شبیه» است و قدیمی‌تر (اصلی) اول می‌آید', () => {
  for (const name of ['زرین‌کار آریا', 'شرکت زرین‌کار آریا', 'شرکت محترم زرین‌کار آریا']) {
    const resolved = resolve(name);
    assert.equal(resolved.status, 'similar', name);
    assert.equal(resolved.contactId, null, name);
    assert.deepEqual(resolved.candidates.map((item) => item.id), ['k-original', 'k-duplicate'], name);
  }
});

test('منفی: نامِ یکتا همان «exact» می‌ماند و نام ناشناخته «new»', () => {
  assert.equal(resolve('نوین پخش').status, 'exact');
  assert.equal(resolve('نوین پخش').contactId, 'k-alone');
  assert.equal(resolve('پارس‌نو').status, 'new');
});
