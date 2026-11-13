import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

/**
 * تطبیق بانک به الگوی «فهرست کار» صف حسابدار (پروژهٔ دیزاین، ۲۲ آبان ۱۴۰۵): یک سطر برای هر ردیف
 * بانک، پیشنهاد تطبیق کنار مبلغ، پذیرفتن پیشنهاد اول با تیک حسابرسی، و دلیل کنارگذاری و عبارت قانون
 * در خود سطر — نه در پنجرهٔ prompt مرورگر.
 */

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('کنار مبلغ: نتیجه، پیشنهاد اول، پیشنهاد قانون، یا اینکه مشابهی نیست', async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { reconciliationHint } = await vite.ssrLoadModule('/src/features/ledger/ReconciliationPanel.jsx');
    assert.equal(reconciliationHint({ status: 'matched', resolutionNote: 'تطبیق با ثبت موجود' }), 'تطبیق با ثبت موجود');
    assert.equal(reconciliationHint({ status: 'matched' }), 'تطبیق‌شده');
    assert.equal(reconciliationHint({ status: 'ignored', resolutionNote: 'کارمزد ماهانه' }), 'کنار گذاشته شد: کارمزد ماهانه');
    const top = reconciliationHint({ status: 'unmatched', candidates: [{ category: 'فروش', occurredAt: '2026-11-13T08:00:00Z', score: 100 }, { category: 'سایر', occurredAt: '2026-11-12T08:00:00Z', score: 60 }] });
    assert.match(top, /^فروش · .+ · ۱۰۰٪$/, 'فقط پیشنهاد اول کنار مبلغ');
    assert.equal(reconciliationHint({ status: 'unmatched', candidates: [], ruleSuggestion: { pattern: 'کارمزد', category: 'کارمزد بانکی' } }), 'قانون «کارمزد» ← کارمزد بانکی');
    assert.equal(reconciliationHint({ status: 'unmatched', candidates: [] }), 'تراکنش مشابهی در دفتر نیست');
  } finally { await vite.close(); }
});

test('تیک فقط برای ردیف باز با پیشنهاد؛ ردیف تطبیق‌شده تیک کشیده می‌گیرد؛ هیچ prompt مرورگری نیست', () => {
  const panel = source('src/features/ledger/ReconciliationPanel.jsx');
  assert.doesNotMatch(panel, /window\.prompt/);
  assert.match(panel, /actionable && line\.candidates\?\.length > 0 \? <AuditTick /);
  assert.match(panel, /line\.status === 'matched' \? <span className="inline-grid text-accent" role="img" aria-label="تطبیق‌شده"><AuditTickMark done \/>/);
  assert.match(panel, /const done = await match\(line\.id, line\.candidates\[0\]\.id\);/);
  // سرور برای کنارگذاری دست‌کم ۵ نویسه می‌خواهد؛ دکمه تا آن وقت خاموش است.
  assert.match(panel, /form\.text\.trim\(\)\.length < 5/);
  assert.match(panel, /<table className="queue-table/);
  // اختلاف و ردیف باقی‌مانده رنگ دارند، صفر بی‌رنگ است (بدون text-income برای «همه چیز خوب است»).
  assert.doesNotMatch(panel, /text-income/);
});
