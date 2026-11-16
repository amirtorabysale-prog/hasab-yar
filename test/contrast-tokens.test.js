// کنتراست توکن‌های رنگ در حالت روشن و تاریک (آمادگی انتشار، فاز ۶، ردیف ۱۰۸).
//
// توکن‌ها از خود src/styles.css خوانده می‌شوند؛ هر تغییر رنگ در پروژهٔ دیزاین که متن یا حلقهٔ
// فوکوس را زیر آستانهٔ WCAG ببرد، این‌جا قرمز می‌شود. جفت‌ها و آستانه‌ها در
// scripts/contrast-tokens.mjs است (`node scripts/contrast-tokens.mjs` جدول کامل را می‌دهد).

import test from 'node:test';
import assert from 'node:assert/strict';
import { contrast, measure, over, readTokens } from '../scripts/contrast-tokens.mjs';

// تنها استثنای آگاهانه: حالت فشرده‌شدهٔ دکمهٔ پر در حالت روشن (۳٫۹) فقط هنگام فشار دکمه دیده
// می‌شود و اصلاحش ۷۱ جای فایل‌های رابط پروژهٔ دیزاین را عوض می‌کند. در
// docs/projects/readiness/accessibility.md ثبت شده و به پروژهٔ دیزاین سپرده شده است.
const KNOWN = new Set(['light|text-on-fill روی bg-accent/80 (active)']);

test('محاسبه درست است: سیاه روی سفید ۲۱، هم‌رنگ ۱، و ترکیب شفافیت', () => {
  assert.equal(Math.round(contrast([0, 0, 0], [255, 255, 255]) * 10) / 10, 21);
  assert.equal(contrast([10, 20, 30], [10, 20, 30]), 1);
  assert.deepEqual(over([0, 0, 0], 0.5, [255, 255, 255]), [128, 128, 128]);
});

test('توکن‌های هر دو حالت خوانده می‌شوند', () => {
  const tokens = readTokens();
  for (const theme of ['light', 'dark']) {
    for (const name of ['ink', 'muted', 'accent', 'surface', 'paper', 'on-fill', 'expense', 'income', 'warn']) {
      assert.ok(Array.isArray(tokens[theme][name]), `${theme} ${name}`);
    }
  }
  assert.notDeepEqual(tokens.light.surface, tokens.dark.surface, 'حالت تاریک توکن‌های خودش را دارد');
});

test('هر جفت متن ۴٫۵ و هر حلقهٔ فوکوس ۳، در روشن و تاریک', () => {
  const rows = measure();
  const failed = rows.filter((row) => !row.ok && !KNOWN.has(`${row.theme}|${row.label}`));
  assert.deepEqual(failed.map((row) => `${row.theme}: ${row.label} = ${row.ratio} (لازم ${row.min})`), []);
  // استثنا اگر روزی درست شد، از فهرست برداشته شود.
  for (const key of KNOWN) assert.ok(rows.some((row) => `${row.theme}|${row.label}` === key && !row.ok), `${key} دیگر زیر آستانه نیست؛ از KNOWN بردار`);
});

test('منفی: رنگی که واقعاً کم‌کنتراست است رد می‌شود', () => {
  const tokens = readTokens();
  const weak = { ...tokens, light: { ...tokens.light, muted: [170, 180, 185] } };
  assert.ok(measure(weak).some((row) => row.theme === 'light' && row.label.startsWith('text-muted') && !row.ok));
});

test('هیچ حلقه یا سایهٔ فوکوسی با رنگ کم‌رنگ‌شده نیست (WCAG 1.4.11)', async () => {
  // تیک حسابرسی (۰٫۳۵) و درخت کدینگ (۰٫۵۵) حلقهٔ کم‌رنگ داشتند و زیر ۳:۱ بودند. زمینهٔ کم‌رنگ
  // کنار حلقهٔ سراسری مجاز است؛ خودِ outline یا box-shadow فوکوس نه.
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  const faded = [];
  for (const match of css.matchAll(/([^{}]*:focus(?:-visible|-within)?[^{}]*)\{([^}]*)\}/g)) {
    for (const declaration of match[2].split(';')) {
      if (/^\s*(outline|box-shadow)\s*:/.test(declaration) && /rgb\(var\(--c-[a-z-]+\)\s*\/\s*\.?\d/.test(declaration)) faded.push(`${match[1].trim()} → ${declaration.trim()}`);
    }
  }
  assert.deepEqual(faded, []);
});
