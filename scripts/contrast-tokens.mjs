// کنتراست توکن‌های رنگ در حالت روشن و تاریک (آمادگی انتشار، فاز ۶، ردیف ۱۰۸).
//
//   node scripts/contrast-tokens.mjs        جدول همهٔ جفت‌ها
//
// توکن‌ها از خود src/styles.css خوانده می‌شوند (`:root` و `.dark`)، پس هر تغییر رنگ در
// پروژهٔ دیزاین همین‌جا سنجیده می‌شود. جفت‌ها همان‌هایی‌اند که در رابط واقعاً به کار رفته‌اند
// (شمارش کلاس‌های Tailwind در src): متن روی زمینه، متن روی دکمهٔ پر، متن رنگی روی زمینهٔ
// کم‌رنگ همان رنگ (`bg-accent/10 text-accent`)، و حلقهٔ فوکوس و خط کادر ورودی.
// آستانه‌ها از WCAG 2.2: متن ۴٫۵ (1.4.3)، مرز و حالت اجزای رابط و حلقهٔ فوکوس ۳ (1.4.11).
// آزمون: test/contrast-tokens.test.js.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const STYLES = fileURLToPath(new URL('../src/styles.css', import.meta.url));

/** توکن‌های `--c-*` یک بلوک CSS (اولین `:root {` و اولین `.dark {`). */
export function readTokens(css = readFileSync(STYLES, 'utf8')) {
  const block = (selector) => {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`بلوک ${selector} در styles.css نیست`);
    const body = css.slice(start, css.indexOf('}', start));
    return Object.fromEntries([...body.matchAll(/--c-([a-z-]+):\s*(\d+)\s+(\d+)\s+(\d+)/g)].map((m) => [m[1], [Number(m[2]), Number(m[3]), Number(m[4])]]));
  };
  const light = block(':root');
  return { light, dark: { ...light, ...block('.dark') } };
}

const channel = (value) => { const c = value / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
/** رنگ با شفافیت روی زمینه (مثل `bg-accent/10` روی surface). */
export const over = (color, alpha, base) => color.map((value, index) => Math.round(value * alpha + base[index] * (1 - alpha)));

/**
 * جفت‌ها: [برچسب، پیش‌زمینه، زمینه، آستانه]. پیش‌زمینه و زمینه یا نام توکن‌اند یا
 * `[نام، شفافیت، زمینهٔ زیرین]` برای رنگ کم‌رنگ.
 */
const TEXT = 4.5;
const UI = 3;
export const PAIRS = [
  ...['ink', 'muted', 'accent', 'income', 'expense', 'warn'].flatMap((fg) => ['surface', 'paper', 'subtle', 'rail'].map((bg) => [`text-${fg} روی bg-${bg}`, fg, bg, TEXT])),
  ['text-warn روی warn-bg', 'warn', 'warn-bg', TEXT],
  ['text-ink روی warn-bg', 'ink', 'warn-bg', TEXT],
  ['text-muted روی warn-bg', 'muted', 'warn-bg', TEXT],
  // دکمه‌های پر و حالت hover و active آن‌ها.
  ['text-on-fill روی bg-accent', 'on-fill', 'accent', TEXT],
  ['text-on-fill روی bg-accent/90 (hover)', 'on-fill', ['accent', 0.9, 'surface'], TEXT],
  ['text-on-fill روی bg-accent/80 (active)', 'on-fill', ['accent', 0.8, 'surface'], TEXT],
  ['text-on-fill روی bg-expense', 'on-fill', 'expense', TEXT],
  ['text-on-fill روی bg-income', 'on-fill', 'income', TEXT],
  ['text-on-fill روی bg-warn', 'on-fill', 'warn', TEXT],
  ['text-surface روی bg-ink', 'surface', 'ink', TEXT],
  // تراشه و برچسب فعال: متن رنگی روی زمینهٔ کم‌رنگ همان رنگ.
  ['text-accent روی bg-accent/10', 'accent', ['accent', 0.1, 'surface'], TEXT],
  ['text-accent روی bg-accent/5', 'accent', ['accent', 0.05, 'surface'], TEXT],
  ['text-expense روی bg-expense/10', 'expense', ['expense', 0.1, 'surface'], TEXT],
  ['text-income روی bg-income/10', 'income', ['income', 0.1, 'surface'], TEXT],
  ['text-ink روی bg-accent/10', 'ink', ['accent', 0.1, 'surface'], TEXT],
  // اجزای رابط (1.4.11): حلقهٔ فوکوس روی هر زمینه.
  // تیک حسابرسی خالی (رنگ آیکن = muted)، روزهای ماه کناری انتخاب‌گر تاریخ (text-muted).
  ['آیکن تیک حسابرسی خالی روی bg-surface', 'muted', 'surface', UI],
  ...['surface', 'paper', 'subtle', 'rail'].map((bg) => [`حلقهٔ فوکوس accent روی bg-${bg}`, 'accent', bg, UI]),
];

const resolve = (spec, tokens) => (Array.isArray(spec) ? over(tokens[spec[0]], spec[1], tokens[spec[2]]) : tokens[spec]);

export function measure(tokens = readTokens()) {
  const rows = [];
  for (const theme of ['light', 'dark']) {
    for (const [label, fg, bg, min] of PAIRS) {
      const ratio = contrast(resolve(fg, tokens[theme]), resolve(bg, tokens[theme]));
      rows.push({ theme, label, ratio: Math.round(ratio * 100) / 100, min, ok: ratio >= min });
    }
  }
  return rows;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const rows = measure();
  console.log('| حالت | جفت | کنتراست | لازم | |\n|---|---|---|---|---|');
  for (const row of rows) console.log(`| ${row.theme === 'light' ? 'روشن' : 'تاریک'} | ${row.label} | ${row.ratio.toFixed(2)} | ${row.min} | ${row.ok ? '✓' : '✗'} |`);
  const failed = rows.filter((row) => !row.ok);
  console.log(`\n${rows.length} جفت، ${failed.length} زیر آستانه.`);
}
