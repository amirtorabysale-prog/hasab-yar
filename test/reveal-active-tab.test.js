// زبانهٔ فعال هر نوار زبانه در دید می‌ماند (src/lib/revealActiveTab.js).
//
// دیده‌شده روی سایت، ۲۵ آبان ۱۴۰۵: «تنظیمات › رویدادهای امنیتی» برای مدیر سامانه باز بود
// ولی در نوار زبانه هیچ زبانه‌ای فعال دیده نمی‌شد؛ نه زبانه در نوار ۷۲۸ پیکسلی جا نمی‌شد
// (پهنای محتوا ۸۳۱) و زبانهٔ فعال بیرون از لبهٔ چپ مانده بود.
//
// خانواده: بیرون از لبهٔ چپ (راست‌به‌چپ: زبانه‌های آخر)، بیرون از لبهٔ راست (زبانه‌های اول
// پس از اسکرول)، هر نوار `.section-navigation` در هر صفحه.
// منفی‌ها: زبانه‌ای که کامل دیده می‌شود نوار را تکان نمی‌دهد؛ نواری که زبانهٔ فعالش را با
// `aria-current` نشان ندهد از این سازوکار بیرون می‌ماند، پس آزمون نگهش می‌دارد.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scrollLeftToReveal } from '../src/lib/revealActiveTab.js';

test('عددهای واقعی سایت: زبانهٔ نهم بیرون از لبهٔ چپ، نوار به اندازهٔ همان فاصله جابه‌جا می‌شود', () => {
  const next = scrollLeftToReveal({ navLeft: 267, navRight: 995, itemLeft: 164, itemRight: 277, scrollLeft: 0 });
  assert.equal(next, -115, 'راست‌به‌چپ: scrollLeft منفی یعنی به چپ');
  // پس از جابه‌جایی، لبهٔ چپ زبانه ۱۲ پیکسل درون نوار است.
  assert.equal(164 - next, 267 + 12);
});

test('بیرون از لبهٔ راست: نوار به راست برمی‌گردد', () => {
  assert.equal(scrollLeftToReveal({ navLeft: 267, navRight: 995, itemLeft: 980, itemRight: 1060, scrollLeft: -103 }), -103 + 65 + 12);
});

test('منفی: زبانه‌ای که کامل در دید است نوار را تکان نمی‌دهد', () => {
  assert.equal(scrollLeftToReveal({ navLeft: 267, navRight: 995, itemLeft: 300, itemRight: 400, scrollLeft: -40 }), -40);
  assert.equal(scrollLeftToReveal({ navLeft: 267, navRight: 995, itemLeft: 267, itemRight: 995, scrollLeft: 0 }), 0);
});

test('هر نوار زبانه زبانهٔ فعالش را با aria-current نشان می‌دهد و سازوکار در شروع برنامه نصب است', () => {
  const root = fileURLToPath(new URL('../src/', import.meta.url));
  const files = [];
  const walk = (folder) => { for (const entry of readdirSync(folder, { withFileTypes: true })) { const path = join(folder, entry.name); if (entry.isDirectory()) walk(path); else if (entry.name.endsWith('.jsx')) files.push(path); } };
  walk(root);
  const missing = [];
  let navs = 0;
  for (const path of files) {
    const source = readFileSync(path, 'utf8');
    let index = source.indexOf('className="section-navigation');
    while (index >= 0) {
      navs += 1;
      const end = source.indexOf('</nav>', index);
      if (!source.slice(index, end < 0 ? index + 1500 : end).includes('aria-current')) missing.push(path);
      index = source.indexOf('className="section-navigation', index + 1);
    }
  }
  assert.ok(navs >= 8, `نوارهای زبانه پیدا نشدند (${navs})`);
  assert.deepEqual(missing, []);
  assert.match(readFileSync(join(root, 'main.jsx'), 'utf8'), /installActiveTabReveal\(\)/);
});
