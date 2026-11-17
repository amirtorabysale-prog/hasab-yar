import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

/**
 * کارتابل اسناد به الگوی فهرست کار (پروژهٔ دیزاین، ۲۷ آبان ۱۴۰۵): مرحله‌ها با شمار، یک سطر جدول
 * برای هر سند، تأیید سندِ منتظر کنترل با «تیک حسابرسی»، و سطرهای سند زیر همان ردیف.
 *
 * خانواده: سه وضعیت (در انتظار کنترل، برگشتی، پیش‌نویس) × دو نقش (کنترل‌کننده، ثبت‌کننده)، دفتر
 * تک‌کنترل‌کننده، کارتابل خالی، دفتری با سندِ بیش از سقف فهرست، و صف «درخواست‌های تأیید».
 */

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const withVite = async (run) => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try { return await run(vite); } finally { await vite.close(); }
};

const STATES = [
  { id: 'draft', label: 'پیش‌نویس' }, { id: 'submitted', label: 'در انتظار کنترل' },
  { id: 'returned', label: 'برگشتی' }, { id: 'approved', label: 'کنترل‌شده' },
];
const entry = (id, approvalState, extra = {}) => ({
  id, documentNumber: Number(id.replace(/\D/g, '')) || 1, occurredAt: '2026-11-10T08:00:00.000Z', memo: `سند ${id}`,
  approvalState, approvalLabel: STATES.find((state) => state.id === approvalState).label, total: 12_500_000, ...extra,
});
const worklist = (items, summary = {}, checkers = { soloChecker: false }) => {
  const count = (state) => items.filter((item) => item.approvalState === state).length;
  const base = { draft: count('draft'), submitted: count('submitted'), returned: count('returned'), approved: 0 };
  const merged = { ...base, ...summary };
  const pending = merged.draft + merged.submitted + merged.returned;
  return { items, states: STATES, checkers, summary: { ...merged, pending, clear: pending === 0 } };
};
const render = async (vite, props) => {
  const { JournalWorklistPanel } = await vite.ssrLoadModule('/src/features/accounting/AccountingPage.jsx');
  return renderToStaticMarkup(React.createElement(JournalWorklistPanel, { notify() {}, refresh() {}, ...props }));
};
const THREE = [entry('e1', 'submitted'), entry('e2', 'returned', { returnReason: 'حساب معین اشتباه است' }), entry('e3', 'draft')];

test('کنترل‌کننده: جدول با مرحله‌های شماردار؛ تیک فقط برای سند در انتظار کنترل، «ارسال» برای پیش‌نویس و برگشتی', async () => {
  await withVite(async (vite) => {
    const html = await render(vite, { worklist: worklist(THREE), canApprove: true });
    assert.match(html, /<table class="queue-table/);
    assert.doesNotMatch(html, /<article/);
    // مرحله‌ها با شمار، «همه» فشرده.
    assert.match(html, /aria-pressed="true">همه<span class="numbers">۳<\/span>/);
    for (const label of ['در انتظار کنترل', 'برگشتی', 'پیش‌نویس']) assert.match(html, new RegExp(`aria-pressed="false">${label}<span class="numbers">۱</span>`), label);
    // یک تیک، برای همان یک سند در انتظار کنترل؛ نامش شمارهٔ سند را می‌گوید.
    assert.equal((html.match(/class="audit-tick"/g) || []).length, 1);
    assert.match(html, /aria-label="تأیید سند ۱"/);
    // پیش‌نویس و برگشتی هر کدام «ارسال» با نام کامل.
    assert.equal((html.match(/class="worklist-send"/g) || []).length, 2);
    assert.match(html, /aria-label="ارسال سند ۲ برای کنترل"/);
    assert.match(html, /aria-label="ارسال سند ۳ برای کنترل"/);
    // وضعیت نقطهٔ رنگی است، نه برچسب قرصی؛ برگشتی هشدار می‌گیرد و پیش‌نویس خنثی می‌ماند.
    assert.match(html, /class="queue-stage tone-accent">در انتظار کنترل/);
    assert.match(html, /class="queue-stage tone-warn">برگشتی/);
    assert.match(html, /class="queue-stage tone-idle">پیش‌نویس/);
    // مبلغ خنثی و فارسی.
    assert.match(html, /۱۲٬۵۰۰٬۰۰۰|۱۲,۵۰۰,۰۰۰/);
  });
});

test('ثبت‌کنندهٔ بی‌اجازهٔ کنترل: هیچ تیکی نمی‌بیند ولی سند خودش را می‌فرستد', async () => {
  await withVite(async (vite) => {
    const html = await render(vite, { worklist: worklist(THREE), canApprove: false });
    assert.doesNotMatch(html, /class="audit-tick"/);
    assert.equal((html.match(/class="worklist-send"/g) || []).length, 2);
  });
});

test('دفتر تک‌کنترل‌کننده: یک خط سادهٔ بی‌کادر و بی واژهٔ فنی؛ برای ثبت‌کننده و کارتابل خالی دیده نمی‌شود', async () => {
  await withVite(async (vite) => {
    const solo = { soloChecker: true };
    const shown = await render(vite, { worklist: worklist(THREE, {}, solo), canApprove: true });
    assert.match(shown, /این دفتر کنترل‌کنندهٔ دیگری ندارد/);
    assert.doesNotMatch(shown, /Audit Log/);
    assert.doesNotMatch(await render(vite, { worklist: worklist(THREE, {}, solo), canApprove: false }), /کنترل‌کنندهٔ دیگری/);
    assert.doesNotMatch(await render(vite, { worklist: worklist([], {}, solo), canApprove: true }), /کنترل‌کنندهٔ دیگری/);
    assert.doesNotMatch(await render(vite, { worklist: worklist(THREE), canApprove: true }), /کنترل‌کنندهٔ دیگری/);
  });
});

test('کارتابل خالی: یک جمله، بی‌جدول و بی‌مرحله', async () => {
  await withVite(async (vite) => {
    const html = await render(vite, { worklist: worklist([]), canApprove: true });
    assert.match(html, /سندی در جریان نیست\./);
    assert.doesNotMatch(html, /<table/);
    assert.doesNotMatch(html, /queue-stages/);
    // بی‌خلاصه (هنوز نخوانده) هیچ‌چیز.
    assert.equal(await render(vite, { worklist: null, canApprove: true }), '');
  });
});

test('دفتر با سندِ بیش از سقف فهرست: شمار مرحله از کل دفتر است و بریدگی گفته می‌شود، نه بی‌صدا', async () => {
  await withVite(async (vite) => {
    const { worklistStageCount } = await vite.ssrLoadModule('/src/features/accounting/AccountingPage.jsx');
    assert.equal(worklistStageCount({ pending: 3200, draft: 3198 }, 'all'), 3200);
    assert.equal(worklistStageCount({ pending: 3200, draft: 3198 }, 'draft'), 3198);
    assert.equal(worklistStageCount({ pending: 2 }, 'returned'), 0);
    assert.equal(worklistStageCount(null, 'all'), 0);
    // بکاپ پارسیان: ۳۱۹۸ پیش‌نویس در دفتر، سه ردیف بارشده.
    const html = await render(vite, { worklist: worklist(THREE, { draft: 3198 }), canApprove: true });
    assert.match(html, /همه<span class="numbers">۳٬?۲۰۰<\/span>|همه<span class="numbers">۳۲۰۰<\/span>/);
    assert.match(html, /۳ سند از ۳۲۰۰ سند نشان داده شده است\. بقیه در «دفتر اسناد» با فیلتر وضعیت دیده می‌شوند\./);
    // بی‌بریدگی، بی‌یادداشت.
    assert.doesNotMatch(await render(vite, { worklist: worklist(THREE), canApprove: true }), /نشان داده شده است/);
  });
  // صفحه سقف سرور را می‌خواهد، نه پیش‌فرض ۵۰.
  assert.match(source('src/features/accounting/WorklistPage.jsx'), /const WORKLIST_LIMIT = 200;/);
  assert.match(source('src/features/accounting/WorklistPage.jsx'), /api\.journalWorklist\(WORKLIST_LIMIT\)/);
  assert.match(source('src/lib/api.js'), /journalWorklist: \(limit = 50\) => request\(`\/api\/accounting\/journal\/worklist\?limit=\$\{encodeURIComponent\(limit\)\}`\)/);
});

test('سطرهای سند زیر همان ردیف: کنترل‌کننده سند را می‌بیند؛ مرحله می‌ماند و پاسخ سرور بی‌صدا رد نمی‌شود', () => {
  const page = source('src/features/accounting/AccountingPage.jsx');
  const panel = page.slice(page.indexOf('function WorklistDetail('));
  assert.match(panel, /api\.journal\(\{ entryId: item\.id \}\)/);
  assert.match(panel, /<caption className="sr-only">سطرهای سند /);
  for (const head of ['کد', 'حساب', 'شرح', 'بدهکار', 'بستانکار']) assert.match(panel, new RegExp(`>${head}</th>`), head);
  assert.match(panel, /دلیل برگشت:<\/span> \{item\.returnReason\}/);
  assert.match(panel, /aria-expanded=\{open\} aria-controls=\{detailId\}/);
  assert.match(panel, /useStickyState\('worklist\.stage', 'all'\)/);
  // مرحلهٔ خالی‌شده به «همه» برمی‌گردد.
  assert.match(panel, /const activeStage = stage !== 'all' && !worklistStageCount\(summary, stage\) \? 'all' : stage;/);
  // سند تأییدشده‌ای که پیش‌پرداخت بی‌برنامه ساخته، در پیام گفته می‌شود.
  assert.match(panel, /result\?\.unscheduledTimingBalances\?\.length/);
  assert.match(panel, /برنامهٔ شناسایی ندارد/);
  // بدهکار و بستانکار خنثی‌اند و برچسب قرصی وضعیت رفته است.
  assert.doesNotMatch(page, /APPROVAL_STYLE/);
  assert.doesNotMatch(panel, /text-income|rounded-xl|font-bold|font-extrabold|active:bg-accent\/80/);
  assert.match(source('src/styles.css'), /\.worklist-send \{ height: 30px;/);
});

test('درخواست‌های تأیید: همان جدول؛ تأیید با تیک و دلیلِ اجباری، رد و لغو زیر سطر', () => {
  const panel = source('src/features/accounting/ApprovalRequestsPanel.jsx');
  assert.match(panel, /<table className="queue-table/);
  assert.doesNotMatch(panel, /<article|rounded-xl|font-bold|active:bg-accent\/80|bg-income/);
  assert.match(panel, /item\.status === 'pending' && canApprove && <AuditTick /);
  assert.match(panel, /item\.status === 'approved' && <button[^\n]*className="worklist-send">اجرا</);
  // تأیید با دلیل کوتاه پیش‌تر بی‌هیچ پیامی هیچ کاری نمی‌کرد؛ حالا دکمهٔ پنجره تا سه نویسه خاموش است.
  assert.match(panel, /minLength: 3, multiline: true, confirmLabel: 'تأیید درخواست'/);
  assert.doesNotMatch(panel, /reason\.trim\(\)\.length < 3/);
  // رد بی‌دلیل مجاز است، ولی «انصراف» دیگر درخواست را رد نمی‌کند.
  assert.match(panel, /minLength: 0, multiline: true, confirmLabel: 'رد درخواست'/);
  assert.match(panel, /if \(reason == null\) return;/);
  // خط تیرهٔ میان‌جمله و ممیز در برچسب‌ها نیست.
  assert.match(panel, /approved: 'تأییدشده، آمادهٔ اجرا'/);
  assert.match(panel, /cash: 'صندوق یا بانک منفی'/);
});
