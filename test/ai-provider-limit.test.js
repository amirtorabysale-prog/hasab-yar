import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { classifyProviderLimit, providerLimitMessage, readProviderErrorBody } from '../server/aiProviderLimit.js';
import { ensureReviewAiSchema, proposeReview } from '../server/accountingReviewAi.js';

/**
 * ۴۲۹ سرویس AI: اعتبارِ تمام‌شده جدا از محدودیتِ موقت (۱۳ آبان ۱۴۰۵: مانده ‎-$0.32 بود و
 * پیام فقط «اعتبار یا سهمیه محدود شده» می‌گفت). بدنه‌ها شکلِ واقعی OpenAI و Gemini‌اند.
 */
const response = (body, headers = {}) => ({
  ok: false, status: 429, headers: { get: (name) => headers[name.toLowerCase()] ?? null },
  json: async () => body,
});
const OPENAI_CREDIT = { error: { message: 'You exceeded your current quota, please check your plan and billing details.', type: 'insufficient_quota', code: 'insufficient_quota' } };
const OPENAI_RATE = { error: { message: 'Rate limit reached for gpt-5.4-mini on tokens per min (TPM).', type: 'tokens', code: 'rate_limit_exceeded' } };
const GEMINI_CREDIT = { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'You exceeded your current quota, please check your plan and billing details.' } };
const GEMINI_RATE = { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'Resource has been exhausted (e.g. check quota).' } };

test('۴۲۹: اعتبارِ تمام‌شده و محدودیتِ موقت از بدنهٔ خطا جدا می‌شوند', () => {
  assert.equal(classifyProviderLimit(response(OPENAI_CREDIT), OPENAI_CREDIT).billing, true);
  assert.equal(classifyProviderLimit(response(OPENAI_RATE), OPENAI_RATE).billing, false);
  assert.equal(classifyProviderLimit(response(GEMINI_CREDIT), GEMINI_CREDIT).billing, true);
  assert.equal(classifyProviderLimit(response(GEMINI_RATE), GEMINI_RATE).billing, false);
  assert.equal(classifyProviderLimit(response({}), {}).billing, false, 'بی‌بدنه: محدودیت موقت، نه ادعای بی‌اعتباری');
  assert.equal(classifyProviderLimit(response(OPENAI_RATE, { 'retry-after': '20' }), OPENAI_RATE).retryAfterSeconds, 20);
  assert.match(providerLimitMessage({ billing: true }), /اعتبار حساب OpenAI تمام شده.*Billing/);
  assert.match(providerLimitMessage({ billing: false, retryAfterSeconds: 20 }), /موقتاً.*۲۰|موقتاً.*20/);
  assert.match(providerLimitMessage({ billing: true }, 'gemini'), /Gemini/);
});

test('۴۲۹: آنچه به لاگ می‌رود فقط کد و نوع و متن کوتاه است، نه کلید یا سرآیند', () => {
  const { upstream } = classifyProviderLimit(response(OPENAI_CREDIT, { authorization: 'Bearer sk-secret' }), OPENAI_CREDIT);
  assert.deepEqual(Object.keys(upstream).sort(), ['code', 'message', 'status', 'type']);
  assert.ok(!JSON.stringify(upstream).includes('sk-secret'));
});

test('خواندن بدنه هرگز نمی‌شکند: پاسخ بی‌json و json خراب', async () => {
  assert.deepEqual(await readProviderErrorBody({ ok: false, status: 429 }), {});
  assert.deepEqual(await readProviderErrorBody({ json: async () => { throw new Error('bad'); } }), {});
});

test('«تحلیل کن»: پیام ۴۲۹ می‌گوید اعتبار تمام شده یا موقت است، و کد همان AI_QUOTA می‌ماند', async () => {
  const before = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = 'test-openai';
  const logged = [];
  const original = console.error;
  console.error = (...args) => logged.push(args);
  try {
    for (const [body, pattern, billing] of [[OPENAI_CREDIT, /اعتبار حساب OpenAI تمام شده/, true], [OPENAI_RATE, /موقتاً/, false]]) {
      const database = new DatabaseSync(':memory:');
      ensureReviewAiSchema(database);
      database.prepare(`INSERT INTO financial_events (id,source_event_id,kind,amount,occurred_at,payload,confidence,route,status)
        VALUES ('one','voice:t','cash-expense',3000000,'2026-11-04','{"evidence":"خرید لوازم","kind":"cash-expense"}','{}','accountant-review','pending')`).run();
      await assert.rejects(proposeReview(database, 'one', { fetcher: async () => response(body) }), (error) => error.code === 'AI_QUOTA' && pattern.test(error.message) && error.billing === billing);
      database.close();
    }
    assert.ok(logged.some(([label, detail]) => /rate limited/.test(label) && detail?.code === 'insufficient_quota'), 'کدِ OpenAI در لاگ');
  } finally {
    console.error = original;
    if (before === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = before;
  }
});
