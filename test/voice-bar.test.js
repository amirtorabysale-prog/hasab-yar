import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

/**
 * نوار ثابت ثبت گفتاری (پروژهٔ دیزاین، تصمیم ۵، ۲۲ آبان ۱۴۰۵): ثبت گفتاری از وسط صفحهٔ «امروز»
 * به نواری پایین همهٔ صفحه‌ها رفت. وضعیت ضبط در App می‌ماند، پس رفتن به صفحهٔ دیگر ضبط را قطع
 * نمی‌کند؛ رفتار دکمهٔ ضبط عیناً همان قبلی است.
 */

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const props = (patch = {}) => ({
  manualText: '', setManualText() {}, parseManual() {}, recordState: 'idle', beginRecording() {}, stopRecording() {}, cancelProcessing() {},
  levels: [4, 4, 4], liveTranscript: '', liveVoiceNote: '', livePreview: [], fastVoiceAvailable: true, voicePath: 'ready', voiceSystemStatus: null, ...patch,
});

test('نوار آماده: دکمهٔ ضبط، جعبهٔ #manual-entry که برگهٔ خطا و نمونه‌ها فوکوسش می‌کنند، و وضعیت زنده', async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { VoiceBar } = await vite.ssrLoadModule('/src/features/today/VoiceBar.jsx');
    const idle = renderToStaticMarkup(React.createElement(VoiceBar, props()));
    assert.match(idle, /aria-label="شروع ضبط صوتی"/);
    assert.match(idle, /id="manual-entry"/);
    assert.match(idle, /aria-live="polite"[^>]*>آماده</);
    assert.doesNotMatch(idle, /voice-bar-live/, 'بی ضبط، پنل زنده بسته است');
    assert.match(idle, /<button[^>]*disabled=""[^>]*>بررسی<\/button>/, 'جعبهٔ خالی دکمهٔ بررسی را خاموش نگه می‌دارد');

    const live = renderToStaticMarkup(React.createElement(VoiceBar, props({ recordState: 'recording', liveTranscript: 'قبض برق پنج میلیون', livePreview: [{ amount: 5_000_000 }] })));
    assert.match(live, /aria-label="پایان ضبط"/);
    assert.match(live, /aria-pressed="true"/);
    assert.match(live, /شنیدم: «قبض برق پنج میلیون»/);
    assert.match(live, /۵.۰۰۰.۰۰۰/);
    assert.match(live, /voice-bar-levels is-on/);
    assert.match(live, /aria-live="polite"[^>]*>در حال شنیدن</);

    const busy = renderToStaticMarkup(React.createElement(VoiceBar, props({ recordState: 'processing' })));
    assert.match(busy, /aria-label="لغو پردازش"/);
    assert.match(busy, />لغو پردازش<\/button>/);

    const quota = renderToStaticMarkup(React.createElement(VoiceBar, props({ voiceQuota: { exhausted: true }, monthLabel: 'آبان' })));
    assert.match(quota, /سهمیهٔ پردازش صوت هوشمند آبان تمام شد/);
    assert.match(quota, /تایپ زندهٔ Chrome و ثبت دستی کار می‌کنند/);
  } finally { await vite.close(); }
});

test('رفتار دکمهٔ ضبط همان قبلی است: لمس، نگه‌داشتن و رها کردن، Space و Enter', () => {
  const bar = source('src/features/today/VoiceBar.jsx');
  assert.match(bar, /if \(gesture\.action === 'started' && pointerReleaseAction\(Date\.now\(\) - gesture\.startedAt\) === 'stop'\) stop\(\);/);
  assert.match(bar, /event\.currentTarget\.setPointerCapture\?\.\(event\.pointerId\);/);
  assert.match(bar, /onPointerCancel=\{cancelPointer\}/);
  assert.match(bar, /if \(!\[' ', 'Enter'\]\.includes\(event\.key\) \|\| event\.repeat/);
  assert.match(bar, /if \(event\.key === 'Enter' && recording\) stop\(\);/);
  // «/» جعبه را فوکوس می‌کند ولی وسط نوشتن در جعبهٔ دیگر کاری نمی‌کند.
  assert.match(bar, /if \(target\?\.closest\?\.\('input, textarea, select, \[contenteditable="true"\]'\)\) return;/);
});

test('جای نوار: یک بار در App برای همهٔ صفحه‌ها، فقط برای نقشی که می‌نویسد؛ «امروز» دیگر ضبط ندارد', () => {
  const app = source('src/App.jsx');
  assert.equal((app.match(/<VoiceBar\b/g) || []).length, 1);
  assert.match(app, /\{canWrite && <VoiceBar/);
  assert.match(app, /beginRecording=\{\(\) => \{ holdingRef\.current = true; startRecording\(\); \}\}/);
  // برگهٔ خطای ضبط هنوز «ورود دستی» را به همین جعبه می‌فرستد.
  assert.match(app, /document\.getElementById\('manual-entry'\)\?\.focus\(\)/);
  // پیام‌های پایین صفحه روی نوار نمی‌افتند.
  assert.doesNotMatch(app, /fixed bottom-28 left-1\/2/);
  const today = source('src/features/today/TodayPage.jsx');
  for (const gone of ['function Recorder(', 'voice-composer', 'id="manual-entry"', 'beginRecording']) assert.ok(!today.includes(gone), gone);
  const css = source('src/styles.css');
  assert.match(css, /\.voice-bar \{ position: sticky; bottom: 76px;/, 'گوشی: بالای نوار پایین');
  assert.match(css, /@media \(min-width: 1024px\) \{ \.voice-bar \{ bottom: 0;/);
  assert.match(css, /#main-content:has\(> \.voice-bar\) > \.voice-bar \{ margin-top: auto; \}/, 'صفحهٔ کوتاه: نوار ته صفحه');
});
