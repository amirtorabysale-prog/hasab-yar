// مجوز وابستگی‌ها: هر بسته‌ای که با برنامه به سرور یا مرورگر کاربر می‌رود باید مجوز آزاد
// بی‌شرط انتشار کد داشته باشد.
//
// خانواده: بستهٔ production، ابزار ساخت، و دارایی‌های غیرکد (قلم). منفی: مجوز copyleft قوی (GPL،
// AGPL) یا نامشخص در production آزمون را قرمز می‌کند؛ ابزار ساخت با MPL-2.0 پذیرفته است چون
// توزیع نمی‌شود، ولی فقط همان‌هایی که در فهرست نام برده شده‌اند.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isPermissive, licenseReport } from '../scripts/license-report.mjs';

const rows = licenseReport();
// ابزار ساختی که مجوزش آزادِ بی‌شرط نیست ولی فقط هنگام ساخت اجرا می‌شود و توزیع نمی‌شود.
const BUILD_ONLY_EXCEPTIONS = /^lightningcss(-|$)/;

test('عبارت مجوز: OR یکی کافی است، AND همه لازم', () => {
  assert.equal(isPermissive('MIT'), true);
  assert.equal(isPermissive('(MIT OR GPL-3.0)'), true);
  assert.equal(isPermissive('MIT AND GPL-3.0'), false);
  assert.equal(isPermissive('GPL-3.0-only'), false);
  assert.equal(isPermissive('AGPL-3.0'), false);
  assert.equal(isPermissive('نامشخص'), false);
});

test('هر بستهٔ production مجوز آزاد بی‌شرط دارد', () => {
  const production = rows.filter((row) => row.production);
  assert.ok(production.length > 20);
  assert.deepEqual(production.filter((row) => !isPermissive(row.license)).map((row) => `${row.name}: ${row.license}`), []);
});

test('ابزار ساخت: آزاد، یا در فهرست استثنای نام‌برده', () => {
  const odd = rows.filter((row) => !row.production && !isPermissive(row.license) && !BUILD_ONLY_EXCEPTIONS.test(row.name));
  assert.deepEqual(odd.map((row) => `${row.name}: ${row.license}`), []);
});

test('متن مجوز هر بسته‌ای که فرانت import می‌کند همراه برنامه سرو می‌شود', () => {
  const notices = readFileSync('public/third-party-licenses.txt', 'utf8');
  const imported = new Set();
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(js|jsx)$/.test(name)) for (const match of readFileSync(path, 'utf8').matchAll(/from '([^'.][^']*)'/g)) imported.add(match[1].startsWith('@') ? match[1].split('/').slice(0, 2).join('/') : match[1].split('/')[0]);
    }
  };
  walk('src');
  walk('shared');
  const external = [...imported].filter((name) => !name.startsWith('node:'));
  assert.ok(external.includes('react') && external.includes('lucide-react'));
  assert.deepEqual(external.filter((name) => !notices.includes(`${name} `)), [], 'بستهٔ فرانت بی متن مجوز');
  assert.ok(notices.includes('scheduler '), 'وابستگی React');
  assert.match(notices, /Permission is hereby granted/);
});

test('قلم همراه مجوزش توزیع می‌شود و سند مجوزها آن را نام می‌برد', () => {
  assert.match(readFileSync('public/fonts/Vazirmatn-OFL.txt', 'utf8'), /SIL OPEN FONT LICENSE/i);
  const doc = readFileSync('docs/licenses.md', 'utf8');
  for (const word of ['Vazirmatn', 'OFL', 'lucide-react', 'MPL-2.0']) assert.ok(doc.includes(word), word);
});
