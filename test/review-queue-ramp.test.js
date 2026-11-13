import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

/**
 * صف حسابدار به الگوی Ramp (پروژهٔ دیزاین، ۲۲ آبان ۱۴۰۵): مرحله‌ها با شمار، یک سطر جدول برای هر
 * مورد، سند پیشنهادی کنار مبلغ، و تأیید سند آماده با «تیک حسابرسی» در خود سطر.
 */

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const withVite = async (run) => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try { return await run(vite); } finally { await vite.close(); }
};

test('سند پیشنهادی در یک خط: بدهکار ← بستانکار، بی‌تکرار و با نام نقش وقتی حساب نام ندارد', async () => {
  await withVite(async (vite) => {
    const { entrySummary } = await vite.ssrLoadModule('/src/features/review/ReviewQueuePage.jsx');
    assert.equal(entrySummary([{ accountName: 'هزینه برق', debit: 5_000_000 }, { accountName: 'بانک ملت', credit: 5_000_000 }]), 'هزینه برق ← بانک ملت');
    // سند چندسطری: دو سطر هزینه به یک بانک.
    assert.equal(entrySummary([{ accountName: 'هزینه برق', debit: 1 }, { accountName: 'هزینه آب', debit: 1 }, { accountName: 'بانک ملت', credit: 2 }]), 'هزینه برق، هزینه آب ← بانک ملت');
    // یک حساب دو بار در یک طرف، یک بار نوشته می‌شود.
    assert.equal(entrySummary([{ accountName: 'صندوق', debit: 1 }, { accountName: 'صندوق', debit: 1 }, { role: 'receivable', credit: 2 }]), 'صندوق ← طلب از مشتری');
    // جهت وارونه: دریافت از مشتری.
    assert.equal(entrySummary([{ role: 'cash', debit: 3 }, { label: 'آقای رضایی', credit: 3 }]), 'بانک یا صندوق ← آقای رضایی');
    assert.equal(entrySummary([]), '');
    assert.equal(entrySummary([{ accountName: 'هزینه', debit: 0, credit: 0 }]), '');
  });
});

test('تیک حسابرسی: دکمه با نام فارسی، خالی تا تأیید، کشیده با done', async () => {
  await withVite(async (vite) => {
    const { AuditTick } = await vite.ssrLoadModule('/src/components/AuditTick.jsx');
    const idle = renderToStaticMarkup(React.createElement(AuditTick, { label: 'تأیید و ثبت سند', onClick() {} }));
    assert.match(idle, /aria-label="تأیید و ثبت سند"/);
    assert.doesNotMatch(idle, /data-done/);
    assert.doesNotMatch(idle, /is-done/);
    const done = renderToStaticMarkup(React.createElement(AuditTick, { label: 'x', done: true }));
    assert.match(done, /data-done="true"/);
    assert.match(done, /is-done/);
  });
  const css = source('src/styles.css');
  assert.match(css, /\.audit-tick-mark\.is-done path \{ stroke-dasharray: 1; animation: audit-tick-draw \.18s/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\.audit-tick-mark\.is-done path \{ animation: none; \}/);
});

test('صفحهٔ صف: جدول با مرحله‌های شماردار، تیک فقط برای سند آماده، و بی کادر رنگی «چرا در صف است؟»', () => {
  const page = source('src/features/review/ReviewQueuePage.jsx');
  assert.match(page, /className="page-header"/);
  assert.match(page, /<table className="queue-table/);
  assert.match(page, /\['all', 'approve', 'question', 'analysis', 'intake'\]/);
  assert.match(page, /aria-pressed=\{activeStage === path\}/);
  assert.match(page, /kase\.path === 'approve' && !override\s*\? <AuditTick /);
  // مرحلهٔ خالی‌شده به «همه» برمی‌گردد، وگرنه حسابدار جدولی خالی با مرحلهٔ ناپیدا می‌دید.
  assert.match(page, /const activeStage = stage !== 'all' && !counts\[stage\] \? 'all' : stage;/);
  // دلیلِ لازم برای ثبت سطر را باز می‌کند تا جای نوشتن دلیل دیده شود.
  assert.match(page, /if \(result\?\.needReason\) \{ setOverride\(result\.needReason\); onToggle\(true\); \}/);
  assert.doesNotMatch(page, /const TONE = /, 'کادر رنگی دلیل برداشته شد');
  assert.doesNotMatch(page, /rounded-full border px-2\.5/, 'برچسب قرصی رنگی برداشته شد');
  assert.doesNotMatch(page, /border-[rs]-4|border-[se]-4/);
});
