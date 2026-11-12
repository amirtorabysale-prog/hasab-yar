import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * نوار پرش (آبان ۱۴۰۵): «وقتی اسکرول می‌کنیم و پایین می‌رویم، سرتیترها بالای صفحه بیاید تا برای
 * رفتن از یک سرتیتر به دیگری خیلی اسکرول نخواهد؛ مینیمال، تمیز، کوچک و مشخص.»
 *
 * رفتار در مرورگر روی سایت دیده می‌شود؛ این آزمون مرزهایی را نگه می‌دارد که بی‌صدا می‌شکنند.
 */
const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const bar = source('src/app/JumpBar.jsx');
const css = source('src/styles.css');

test('یک بار، درست زیر نوار بالا، برای همهٔ صفحه‌ها', () => {
  const app = source('src/App.jsx');
  assert.match(app, /<\/header>\r?\n\s*<JumpBar routeKey=\{`\$\{screen\}\/\$\{section\}`\} \/>/);
  assert.equal(app.split('<JumpBar ').length, 2);
});

test('از خود صفحه می‌خواند؛ زبانه همان دکمهٔ اصلی را می‌زند', () => {
  assert.match(bar, /querySelectorAll\('\.section-navigation'\)/);
  assert.match(bar, /const sections = pick\('h2'\);/);
  assert.match(bar, /sections\.length >= 2 \? sections : pick\('h2, h3'\)/, 'یک h2: با h3');
  assert.match(bar, /tabButtons\[index\]\?\.click\(\)/, 'مسیر و مجوز همان دکمهٔ صفحه');
  // سرتیترِ پنهان، داخل پنجره، داخل بخش بسته یا هم‌نام زبانه تکرار نمی‌شود.
  assert.match(bar, /details:not\(\[open\]\)/);
  assert.match(bar, /\[role="dialog"\]/);
  assert.match(bar, /const seen = new Set\(taken\);/, 'هم‌نام زبانه یا عنوان صفحه تکرار نمی‌شود');
  // فقط وقتی به کار می‌آید: دست‌کم دو زبانه یا دو سرتیتر، و فقط وقتی از آن‌ها گذشته‌ایم.
  assert.match(bar, /tabs\.length >= 2 \|\| headings\.length >= 2/);
  assert.match(bar, /anchor\.getBoundingClientRect\(\)\.bottom < offset\(\)/);
});

test('آمدنش صفحه را هل نمی‌دهد و پنهانش از کلید Tab بیرون است', () => {
  assert.match(css, /\.jump-bar-slot \{ position: sticky; top: var\(--topbar-h, 64px\); z-index: 19; height: 0; \}/);
  assert.match(bar, /inert=\{!show\}/);
  assert.match(bar, /aria-hidden=\{!show\}/);
  assert.match(css, /#main-content :is\(h2, \.section-navigation\) \{ scroll-margin-top:/, 'هدف پرش زیر نوارها نمی‌رود');
});

test('حرکت: فقط transform و opacity، ease-out کوتاه، و نسخهٔ کم‌حرکت', () => {
  assert.match(css, /\.jump-bar \{[^}]*transition: transform \.2s var\(--ease-out\), opacity \.2s var\(--ease-out\);/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ \.jump-bar \{ transform: none; transition: opacity \.15s ease; \} \}/);
  assert.match(css, /@media \(hover: hover\) and \(pointer: fine\) \{ \.jump-chip:hover/);
  assert.doesNotMatch(css, /\.jump-[a-z-]+ \{[^}]*transition: all/);
});
