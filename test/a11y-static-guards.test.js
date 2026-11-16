// نگهبان‌های ایستای دسترس‌پذیری روی کل src (آمادگی انتشار، فاز ۶، ردیف‌های ۱۰۲ و ۱۰۴).
//
// ممیزی ۲۵ آبان ۱۴۰۵ بی مرورگر انجام شد (docs/projects/readiness/accessibility.md). این‌ها
// الگوهایی‌اند که از روی کد قطعی سنجیده می‌شوند و نباید برگردند:
// - برگهٔ مدال (aria-modal) بی تلهٔ فوکوس: برگهٔ پذیرش شرایط (LegalGate) این‌طور بود و Tab به
//   برنامهٔ پوشیدهٔ پشتش می‌رسید (WCAG 2.4.3، 2.4.11).
// - tabIndex مثبت ترتیب طبیعی را می‌شکند (2.4.3).
// - تصویر بی alt (1.1.1).
// - جلوگیری از بزرگ‌نمایی در viewport (1.4.4).
// - عنصر غیرتعاملی با نقش دکمه ولی بی کلید (2.1.1).

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

function sources(dir = 'src', list = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sources(path, list);
    else if (/\.(jsx|js)$/.test(name)) list.push([path.replace(/\\/g, '/'), readFileSync(path, 'utf8')]);
  }
  return list;
}
const files = sources();

test('هر برگهٔ مدال تلهٔ فوکوس دارد', () => {
  const missing = files.filter(([, text]) => /aria-modal(="true"|=\{true\})/.test(text) && !/useSheetA11y|sheetRefCallback|showModal\(/.test(text)).map(([path]) => path);
  assert.deepEqual(missing, []);
});

test('هیچ tabIndex مثبتی نیست', () => {
  const found = files.flatMap(([path, text]) => [...text.matchAll(/tabIndex=\{?["']?([1-9]\d*)/g)].map(() => path));
  assert.deepEqual(found, []);
});

test('هر <img> صفت alt دارد', () => {
  const found = files.flatMap(([path, text]) => [...text.matchAll(/<img\b[^>]*>/g)].filter((match) => !/\balt=/.test(match[0])).map(() => path));
  assert.deepEqual(found, []);
});

test('viewport بزرگ‌نمایی را نمی‌بندد', () => {
  const html = readFileSync('index.html', 'utf8');
  assert.doesNotMatch(html, /maximum-scale\s*=\s*1(?![.\d])|user-scalable\s*=\s*no/);
});

test('عنصری که role="button" دارد ولی button نیست، با Enter و Space هم کار می‌کند', () => {
  const found = [];
  for (const [path, text] of files) {
    // خط‌به‌خط: «[^>]*>» روی «=>» تابع‌های arrow قطع می‌شد. این تگ‌ها در کد یک‌خطی‌اند.
    for (const line of text.split('\n')) {
      if (!/<(div|span|article|li|tr|section)\b[^\n]*role="button"/.test(line)) continue;
      if (!/onKeyDown=/.test(line) || !/tabIndex=\{?0/.test(line)) found.push(`${path}: ${line.trim().slice(0, 80)}`);
    }
  }
  assert.deepEqual(found, []);
});

test('هر input، select و textarea نام دسترس‌پذیر دارد (برچسب، aria-label یا htmlFor)', async () => {
  // ۲۵ آبان ۱۴۰۵: ۹۹ کنترل فقط placeholder داشتند؛ صفحه‌خوان نام فیلد را نمی‌گفت و placeholder
  // با تایپ ناپدید می‌شد (WCAG 1.3.1، 3.3.2، 4.1.2). همه برچسب گرفتند؛ کنترل تازهٔ بی‌برچسب این‌جا قرمز می‌شود.
  const { unlabeledControls, unlabeledIn } = await import('../scripts/a11y-unlabeled.mjs');
  assert.deepEqual(unlabeledControls().map((row) => `${row.path}:${row.line} ${row.tag.slice(0, 60)}`), []);
  // خود اسکنر: placeholder تنها کافی نیست؛ برچسب دربرگیرنده، aria-label و htmlFor کافی‌اند؛ توضیح شمرده نمی‌شود.
  assert.equal(unlabeledIn('x.jsx', '<input value={a} placeholder="نام" />').length, 1);
  assert.equal(unlabeledIn('x.jsx', '<label>نام<input value={a} /></label>').length, 0);
  assert.equal(unlabeledIn('x.jsx', '<input aria-label="نام" onChange={(e) => set(e)} />').length, 0);
  assert.equal(unlabeledIn('x.jsx', '<label htmlFor="n">نام</label><input id="n" />').length, 0);
  assert.equal(unlabeledIn('x.jsx', '/* <input type="date"> */').length, 0);
});
